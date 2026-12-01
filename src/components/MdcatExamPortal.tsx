import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Download,
  FileCheck2,
  Flag,
  Grid3X3,
  Maximize2,
  Minimize2,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  User,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import {
  downloadCertificatePdf,
  issueVerifiedCertificate,
  subscribeMyCertificates,
} from '../lib/certificateService';
import {
  computeExamRankings,
  computeMdcatPrediction,
  explainMcqViaAi,
  getRankForExamAttempt,
  submitMdcatExamAttempt,
  subscribeAllExamAttempts,
  subscribeExams,
} from '../lib/examService';
import { recordMistakeEntries, type IncomingMistakeInput } from '../lib/mistakeService';
import { subscribeLeaderboardOverrides } from '../lib/rbacService';
import { formatTimerClock, formatTimestampWithTime } from '../lib/validation';
import { CertificateModal } from './CertificateModal';
import type {
  AppView,
  ExamAnswerRecord,
  ExamCertificate,
  ExamLeaderboardOverride,
  MdcatExam,
  MdcatExamAttempt,
} from '../types/library';

interface MdcatExamPortalProps {
  initialExamId?: string | null;
  onConsumeInitialExam?: () => void;
  onNavigate: (view: AppView) => void;
  onRunnerActiveChange?: (active: boolean) => void;
}

type PortalStage = 'lobby' | 'name-gate' | 'mcq-runner' | 'html-runner' | 'result';
type PaletteFilter = 'all' | 'unsolved' | 'solved' | 'marked';
type ReviewFilter = 'all' | 'wrong' | 'correct' | 'marked' | 'unanswered';

interface AiExplanationCacheEntry {
  loading?: boolean;
  error?: string;
  whyWrong?: string;
  whyRight?: string;
  keyTakeaway?: string;
}

export function MdcatExamPortal({
  initialExamId,
  onConsumeInitialExam,
  onNavigate,
  onRunnerActiveChange,
}: MdcatExamPortalProps) {
  const { firebaseUser, profile } = useAuth();
  const { pendingExamId, consumePendingExamId } = useNotifications();
  const { showToast } = useToast();

  const [exams, setExams] = useState<MdcatExam[]>([]);
  const [attempts, setAttempts] = useState<MdcatExamAttempt[]>([]);
  const [leaderboardOverrides, setLeaderboardOverrides] = useState<ExamLeaderboardOverride[]>([]);
  const [myCertificates, setMyCertificates] = useState<ExamCertificate[]>([]);
  const [activeCertificate, setActiveCertificate] = useState<ExamCertificate | null>(null);
  const [previewCertificate, setPreviewCertificate] = useState<ExamCertificate | null>(null);
  const [loading, setLoading] = useState(true);

  // Flow stage
  const [stage, setStage] = useState<PortalStage>('lobby');
  const [selectedExam, setSelectedExam] = useState<MdcatExam | null>(null);
  const [studentNameInput, setStudentNameInput] = useState('');

  // Runner state
  const [answers, setAnswers] = useState<ExamAnswerRecord[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>('all');
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [savedDraftInfo, setSavedDraftInfo] = useState<{
    answers: ExamAnswerRecord[];
    currentIdx: number;
    remainingSeconds: number;
    elapsedSeconds: number;
    studentNameInput: string;
    savedAtMs: number;
  } | null>(null);

  // HTML runner self-score recording modal
  const [htmlScoreModalOpen, setHtmlScoreModalOpen] = useState(false);
  const [htmlSelfCorrectCount, setHtmlSelfCorrectCount] = useState<number>(0);

  // Result & AI explanation state
  const [activeAttempt, setActiveAttempt] = useState<MdcatExamAttempt | null>(null);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('wrong');
  const [aiExplanations, setAiExplanations] = useState<Record<number, AiExplanationCacheEntry>>({});

  const autoSubmitTriggeredRef = useRef(false);

  useEffect(() => {
    const defaultName = profile?.fullName || firebaseUser?.displayName || '';
    if (defaultName && !studentNameInput) {
      setStudentNameInput(defaultName);
    }
  }, [profile?.fullName, firebaseUser?.displayName, studentNameInput]);

  useEffect(() => {
    if (!firebaseUser) {
      setExams([]);
      setAttempts([]);
      setLeaderboardOverrides([]);
      setMyCertificates([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let examsReady = false;
    let attemptsReady = false;
    const done = () => {
      if (examsReady && attemptsReady) setLoading(false);
    };

    const unsubExams = subscribeExams(false, (list) => {
      setExams(list);
      examsReady = true;
      done();
    });
    const unsubAttempts = subscribeAllExamAttempts((list) => {
      setAttempts(list);
      attemptsReady = true;
      done();
    });
    const unsubOverrides = subscribeLeaderboardOverrides(setLeaderboardOverrides);
    const unsubCerts = subscribeMyCertificates(firebaseUser.uid, setMyCertificates);

    return () => {
      unsubExams();
      unsubAttempts();
      unsubOverrides();
      unsubCerts();
    };
  }, [firebaseUser]);

  const myAttempts = useMemo(
    () => (firebaseUser ? attempts.filter((a) => a.studentUid === firebaseUser.uid) : []),
    [attempts, firebaseUser]
  );

  const myPrediction = useMemo(() => computeMdcatPrediction(myAttempts), [myAttempts]);
  const rankings = useMemo(
    () => computeExamRankings(attempts, leaderboardOverrides),
    [attempts, leaderboardOverrides]
  );
  const myRankRow = useMemo(
    () => (firebaseUser ? rankings.find((r) => r.studentUid === firebaseUser.uid) || null : null),
    [rankings, firebaseUser]
  );

  // Notify parent when active exam runner starts/stops (hides Floating AI Tutor)
  useEffect(() => {
    const active = stage === 'mcq-runner' || stage === 'html-runner';
    onRunnerActiveChange?.(active);
    return () => onRunnerActiveChange?.(false);
  }, [stage, onRunnerActiveChange]);

  // Warn browser before accidental refresh/close during active test
  useEffect(() => {
    if (stage !== 'mcq-runner' && stage !== 'html-runner') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [stage]);

  // Sync fullscreen status listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      showToast('Fullscreen restricted by browser frame', 'info', 'Your exam timer and palette remain full-featured.');
    }
  };

  const getDraftKey = useCallback(
    (examId: string) => (firebaseUser ? `mdcat_exam_draft_${firebaseUser.uid}_${examId}` : ''),
    [firebaseUser]
  );

  const clearSavedDraft = useCallback(
    (examId: string) => {
      const k = getDraftKey(examId);
      if (!k) return;
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore storage error
      }
    },
    [getDraftKey]
  );

  // Auto-save active MCQ simulator progress locally so refresh/disconnect never loses answers
  useEffect(() => {
    if (stage !== 'mcq-runner' || !selectedExam || answers.length === 0) return;
    const k = getDraftKey(selectedExam.id);
    if (!k) return;
    try {
      localStorage.setItem(
        k,
        JSON.stringify({
          answers,
          currentIdx,
          remainingSeconds,
          elapsedSeconds,
          studentNameInput,
          savedAtMs: Date.now(),
        })
      );
    } catch {
      // ignore storage quota
    }
  }, [stage, selectedExam, answers, currentIdx, remainingSeconds, elapsedSeconds, studentNameInput, getDraftKey]);

  const handleOpenExamGate = useCallback(
    (exam: MdcatExam) => {
      setSelectedExam(exam);
      setStudentNameInput((prev) => prev || profile?.fullName || firebaseUser?.displayName || '');
      const k = firebaseUser ? `mdcat_exam_draft_${firebaseUser.uid}_${exam.id}` : '';
      let foundDraft = null;
      if (k && exam.mode === 'mcq') {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed?.answers) && parsed.answers.length === exam.questions.length && parsed.remainingSeconds > 0) {
              foundDraft = parsed;
            }
          }
        } catch {
          foundDraft = null;
        }
      }
      setSavedDraftInfo(foundDraft);
      setStage('name-gate');
    },
    [profile?.fullName, firebaseUser]
  );

  // Auto-open linked mock exam (?exam=<id> or announcement deep link)
  useEffect(() => {
    if (!firebaseUser || loading) return;
    const targetId = pendingExamId || initialExamId;
    if (!targetId) return;

    const match = exams.find((ex) => ex.id === targetId);
    if (match) {
      handleOpenExamGate(match);
    } else {
      showToast('Mock test unavailable', 'error', 'This linked mock test is no longer published.');
    }
    if (pendingExamId) consumePendingExamId();
    if (initialExamId) onConsumeInitialExam?.();
  }, [
    firebaseUser,
    loading,
    pendingExamId,
    initialExamId,
    exams,
    handleOpenExamGate,
    consumePendingExamId,
    onConsumeInitialExam,
    showToast,
  ]);

  const handleResumeDraft = () => {
    if (!selectedExam || !savedDraftInfo) return;
    autoSubmitTriggeredRef.current = false;
    setStudentNameInput(savedDraftInfo.studentNameInput || studentNameInput);
    setAnswers(savedDraftInfo.answers);
    setCurrentIdx(Math.min(selectedExam.questions.length - 1, Math.max(0, savedDraftInfo.currentIdx)));
    setRemainingSeconds(savedDraftInfo.remainingSeconds);
    setElapsedSeconds(savedDraftInfo.elapsedSeconds);
    setPaletteFilter('all');
    setAiExplanations({});
    setSavedDraftInfo(null);
    setStage('mcq-runner');
    showToast('Resumed saved exam attempt', 'info', 'All previous answers and remaining time restored.');
  };

  const handleStartExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExam) return;
    const cleanName = studentNameInput.trim();
    if (!cleanName) {
      showToast('Enter your name', 'error', 'Write your full name before starting the exam.');
      return;
    }

    clearSavedDraft(selectedExam.id);
    setSavedDraftInfo(null);
    autoSubmitTriggeredRef.current = false;
    const totalSec = Math.max(60, selectedExam.timerMinutes * 60);
    setRemainingSeconds(totalSec);
    setElapsedSeconds(0);
    setCurrentIdx(0);
    setPaletteFilter('all');
    setAiExplanations({});

    if (selectedExam.mode === 'mcq') {
      setAnswers(
        selectedExam.questions.map((q) => ({
          number: q.number,
          selectedIndex: null,
          correctIndex: q.correctIndex,
          markedForReview: false,
          note: '',
        }))
      );
      setStage('mcq-runner');
    } else {
      setHtmlSelfCorrectCount(selectedExam.questionCount);
      setHtmlScoreModalOpen(false);
      setStage('html-runner');
    }
  };

  const handleFinishMcqExam = useCallback(async () => {
    if (!selectedExam || !firebaseUser || submitting) return;
    setSubmitting(true);
    setConfirmSubmitOpen(false);
    try {
      const attempt = await submitMdcatExamAttempt({
        exam: selectedExam,
        studentUid: firebaseUser.uid,
        studentName: studentNameInput.trim() || profile?.fullName || 'Student',
        answers,
        durationSeconds: elapsedSeconds,
        existingAttemptsForStudent: myAttempts,
      });

      // Auto-capture incorrect exam MCQs into the student's Mistake Notebook
      const wrongInputs: IncomingMistakeInput[] = [];
      selectedExam.questions.forEach((q, idx) => {
        const ans = answers[idx];
        if (ans && ans.selectedIndex !== null && ans.selectedIndex !== q.correctIndex) {
          wrongInputs.push({
            sourceType: 'exam',
            sourceId: selectedExam.id,
            sourceTitle: selectedExam.title,
            subject: q.subject || 'Biology',
            chapter: `${q.subject || 'MDCAT'} Mock Paper`,
            difficulty: 'Medium',
            question: q.question,
            options: q.options,
            selectedIndex: ans.selectedIndex,
            correctIndex: q.correctIndex,
            explanation: q.explanation,
          });
        }
      });
      if (wrongInputs.length > 0) {
        void recordMistakeEntries(firebaseUser.uid, wrongInputs);
      }

      clearSavedDraft(selectedExam.id);
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
      setActiveAttempt(attempt);
      try {
        const cert = await issueVerifiedCertificate(attempt);
        setActiveCertificate(cert);
      } catch {
        setActiveCertificate(null);
      }
      setReviewFilter(attempt.wrongCount > 0 ? 'wrong' : 'all');
      setStage('result');
      showToast(
        'Exam submitted & certificate issued',
        'success',
        `Score: ${attempt.correctCount}/${attempt.totalQuestions} (${attempt.percentage}%)`
      );
    } catch (err) {
      showToast('Submission failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }, [selectedExam, firebaseUser, submitting, studentNameInput, profile?.fullName, answers, elapsedSeconds, myAttempts, showToast, clearSavedDraft]);

  // Countdown timer when running MCQ or HTML exam
  useEffect(() => {
    if (stage !== 'mcq-runner' && stage !== 'html-runner') return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          if (stage === 'mcq-runner' && !autoSubmitTriggeredRef.current) {
            autoSubmitTriggeredRef.current = true;
            void handleFinishMcqExam();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [stage, handleFinishMcqExam]);

  const handleSelectOption = (optionIndex: number) => {
    setAnswers((prev) =>
      prev.map((a, idx) => (idx === currentIdx ? { ...a, selectedIndex: optionIndex } : a))
    );
  };

  const handleClearOption = () => {
    setAnswers((prev) =>
      prev.map((a, idx) => (idx === currentIdx ? { ...a, selectedIndex: null } : a))
    );
  };

  const handleToggleMarkReview = () => {
    setAnswers((prev) =>
      prev.map((a, idx) =>
        idx === currentIdx ? { ...a, markedForReview: !a.markedForReview } : a
      )
    );
  };

  const handleUpdateQuestionNote = (note: string) => {
    setAnswers((prev) =>
      prev.map((a, idx) => (idx === currentIdx ? { ...a, note: note.slice(0, 200) } : a))
    );
  };

  const handleRecordHtmlCompletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExam || !firebaseUser || submitting) return;
    setSubmitting(true);
    try {
      const attempt = await submitMdcatExamAttempt({
        exam: selectedExam,
        studentUid: firebaseUser.uid,
        studentName: studentNameInput.trim() || profile?.fullName || 'Student',
        answers: [],
        durationSeconds: elapsedSeconds,
        existingAttemptsForStudent: myAttempts,
        manualHtmlCorrectCount: htmlSelfCorrectCount,
      });
      setHtmlScoreModalOpen(false);
      setActiveAttempt(attempt);
      try {
        const cert = await issueVerifiedCertificate(attempt);
        setActiveCertificate(cert);
      } catch {
        setActiveCertificate(null);
      }
      setReviewFilter('all');
      setStage('result');
      showToast('HTML Test score & certificate saved', 'success', `Predicted MDCAT: ${attempt.predictedMdcat180}/180`);
    } catch (err) {
      showToast('Could not save score', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAskAiExplain = async (questionIndex: number, examObj: MdcatExam, attemptObj: MdcatExamAttempt) => {
    const q = examObj.questions[questionIndex];
    const ans = attemptObj.answers[questionIndex];
    if (!q) return;

    setAiExplanations((prev) => ({ ...prev, [questionIndex]: { loading: true } }));
    try {
      const result = await explainMcqViaAi({
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        selectedIndex: ans?.selectedIndex ?? null,
        subject: q.subject,
        studentName: attemptObj.studentName,
      });
      setAiExplanations((prev) => ({
        ...prev,
        [questionIndex]: {
          loading: false,
          whyWrong: result.whyWrong,
          whyRight: result.whyRight,
          keyTakeaway: result.keyTakeaway,
        },
      }));
    } catch (err) {
      setAiExplanations((prev) => ({
        ...prev,
        [questionIndex]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to load AI explanation.',
        },
      }));
    }
  };

  const runnerStats = useMemo(() => {
    const solved = answers.filter((a) => a.selectedIndex !== null).length;
    const marked = answers.filter((a) => a.markedForReview).length;
    const unsolved = answers.length - solved;
    return { solved, marked, unsolved, total: answers.length };
  }, [answers]);

  const paletteItems = useMemo(() => {
    return answers
      .map((a, idx) => ({ a, idx }))
      .filter(({ a }) => {
        if (paletteFilter === 'solved') return a.selectedIndex !== null;
        if (paletteFilter === 'unsolved') return a.selectedIndex === null;
        if (paletteFilter === 'marked') return a.markedForReview;
        return true;
      });
  }, [answers, paletteFilter]);

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14 text-center space-y-5">
        <div className="rounded-3xl border border-emerald-900/15 bg-white p-8 sm:p-10 space-y-4">
          <Trophy className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-950">
            MDCAT Blaze Mock Exam &amp; Score Predictor Portal
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
            Sign in to attempt full-length 180-MCQ timed mock papers, AI-explained quizzes, interactive HTML papers inside the app, and track your rank and predicted MDCAT score out of 180.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-900"
          >
            Sign In to Enter Exam Portal
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // STAGE 2: NAME GATE
  if (stage === 'name-gate' && selectedExam) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <button
          type="button"
          onClick={() => setStage('lobby')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 hover:underline mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Exam Portal
        </button>

        <form
          onSubmit={handleStartExam}
          className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6 shadow-xs"
        >
          <div className="space-y-2 border-b border-slate-100 pb-4">
            <p className="text-xs font-semibold text-emerald-800">
              {selectedExam.mode === 'html' ? 'IN-APP INTERACTIVE HTML TEST' : 'MDCAT MOCK EXAMINATION'}
            </p>
            <h1 className="font-display text-2xl font-extrabold text-slate-900">
              {selectedExam.title}
            </h1>
            {selectedExam.description && (
              <p className="text-sm text-slate-600 leading-relaxed">{selectedExam.description}</p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-mono-tabular text-xl font-bold text-emerald-950">
                {selectedExam.questionCount}
              </p>
              <p className="text-[11px] text-slate-600">Questions</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-mono-tabular text-xl font-bold text-emerald-950">
                {selectedExam.timerMinutes}m
              </p>
              <p className="text-[11px] text-slate-600">Time Limit</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-mono-tabular text-sm font-bold text-slate-900 pt-1">
                {selectedExam.negativeMarking ? '-0.25' : 'None'}
              </p>
              <p className="text-[11px] text-slate-600 mt-1">Neg. Marking</p>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-800">
              Write Your Full Name (Displayed on Scorecard &amp; Rank Leaderboard) *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                maxLength={120}
                value={studentNameInput}
                onChange={(e) => setStudentNameInput(e.target.value)}
                placeholder="Enter your full name..."
                className="w-full min-h-[48px] rounded-xl border border-slate-300 pl-10 pr-4 py-2.5 text-sm font-medium focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {savedDraftInfo && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
              <p className="text-xs font-bold text-amber-950">
                Unfinished Exam Draft Detected ({savedDraftInfo.answers.filter((a) => a.selectedIndex !== null).length}/{selectedExam.questionCount} solved · {formatTimerClock(savedDraftInfo.remainingSeconds)} left)
              </p>
              <button
                type="button"
                onClick={handleResumeDraft}
                className="w-full min-h-[42px] rounded-xl bg-amber-400 px-4 text-xs font-extrabold text-emerald-950 hover:bg-amber-300"
              >
                Resume Saved Attempt
              </button>
            </div>
          )}

          <button
            type="submit"
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-950 transition-colors"
          >
            {selectedExam.mode === 'html'
              ? 'Open Paper Inside App'
              : savedDraftInfo
                ? 'Start Fresh Attempt Instead'
                : 'Start Timed Exam'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    );
  }

  // STAGE 3A: ONE-BY-ONE MCQ RUNNER
  if (stage === 'mcq-runner' && selectedExam) {
    const q = selectedExam.questions[currentIdx];
    const ans = answers[currentIdx];
    const isLowTime = remainingSeconds > 0 && remainingSeconds <= 300;

    return (
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4">
        {/* Sticky Exam Header */}
        <header className="sticky top-16 z-30 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-md p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-800 truncate">
              Candidate: {studentNameInput} · Q{currentIdx + 1} of {selectedExam.questions.length}
            </p>
            <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {selectedExam.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-mono-tabular text-sm font-bold ${
                isLowTime
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-950'
              }`}
            >
              <Clock className="w-4 h-4" aria-hidden="true" />
              <span>{formatTimerClock(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen Exam Mode'}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmExitOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Exit
            </button>

            <button
              type="button"
              onClick={() => setMobilePaletteOpen((p) => !p)}
              className="lg:hidden min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <Grid3X3 className="w-4 h-4" />
              Tracker ({runnerStats.solved}/{runnerStats.total})
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmSubmitOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {submitting ? 'Submitting...' : 'Submit Paper'}
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Active Question Panel */}
          <div className="lg:col-span-8 space-y-4">
            {q && ans && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                    <span className="font-mono-tabular text-sm font-bold text-emerald-950">
                      MCQ #{q.number}
                    </span>
                    <span>·</span>
                    <span className="text-emerald-800">{q.subject}</span>
                    <span>·</span>
                    <span
                      className={
                        ans.selectedIndex !== null ? 'text-emerald-700' : 'text-amber-700'
                      }
                    >
                      {ans.selectedIndex !== null ? 'Solved' : 'Unsolved'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleMarkReview}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      ans.markedForReview
                        ? 'border-amber-400 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                    {ans.markedForReview ? 'Mentioned / Marked' : 'Mention / Mark MCQ'}
                  </button>
                </div>

                <p className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                  {q.question}
                </p>

                <div className="space-y-3">
                  {q.options.map((opt, oIdx) => {
                    const selected = ans.selectedIndex === oIdx;
                    return (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => handleSelectOption(oIdx)}
                        className={`w-full min-h-[52px] text-left rounded-xl border p-4 flex items-start gap-3.5 transition-colors ${
                          selected
                            ? 'border-emerald-800 bg-emerald-50/80 text-emerald-950 font-semibold ring-1 ring-emerald-800'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold font-mono-tabular shrink-0 border ${
                            selected
                              ? 'bg-emerald-900 text-white border-emerald-900'
                              : 'bg-slate-50 text-slate-700 border-slate-300'
                          }`}
                        >
                          {String.fromCharCode(65 + oIdx)}
                        </span>
                        <span className="text-sm sm:text-base leading-snug pt-0.5">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Optional note to mention/tag this MCQ */}
                <div className="pt-2">
                  <input
                    type="text"
                    maxLength={200}
                    value={ans.note || ''}
                    onChange={(e) => handleUpdateQuestionNote(e.target.value)}
                    placeholder="Optional note on this MCQ (e.g., Recheck formula or review with AI after test)..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                </div>

                {/* Bottom Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentIdx === 0}
                      onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Previous
                    </button>

                    {ans.selectedIndex !== null && (
                      <button
                        type="button"
                        onClick={handleClearOption}
                        className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Clear Answer
                      </button>
                    )}
                  </div>

                  {currentIdx < selectedExam.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentIdx((i) => Math.min(selectedExam.questions.length - 1, i + 1))
                      }
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900"
                    >
                      Save &amp; Next
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConfirmSubmitOpen(true)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Finish &amp; View Results
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Solved / Unsolved / Mentioned MCQ Tracker Palette */}
          <aside
            className={`lg:col-span-4 ${
              mobilePaletteOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 lg:sticky lg:top-36">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  MCQ Solved &amp; Review Tracker
                </h2>
                <button
                  type="button"
                  onClick={() => setMobilePaletteOpen(false)}
                  className="lg:hidden text-xs font-semibold text-slate-500"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2">
                  <p className="font-mono-tabular font-bold text-emerald-900">{runnerStats.solved}</p>
                  <p className="text-[11px] text-emerald-800">Solved</p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                  <p className="font-mono-tabular font-bold text-slate-900">{runnerStats.unsolved}</p>
                  <p className="text-[11px] text-slate-600">Unsolved</p>
                </div>
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-2">
                  <p className="font-mono-tabular font-bold text-amber-900">{runnerStats.marked}</p>
                  <p className="text-[11px] text-amber-800">Mentioned</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unsolved', label: 'Unsolved' },
                    { id: 'solved', label: 'Solved' },
                    { id: 'marked', label: 'Mentioned' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPaletteFilter(f.id)}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors ${
                      paletteFilter === f.id
                        ? 'bg-white text-emerald-950 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-6 gap-1.5 max-h-[340px] overflow-y-auto pr-1">
                {paletteItems.map(({ a, idx }) => {
                  const isCurrent = idx === currentIdx;
                  const isSolved = a.selectedIndex !== null;
                  const isMarked = a.markedForReview;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(idx);
                        setMobilePaletteOpen(false);
                      }}
                      title={`Q${a.number} · ${isSolved ? 'Solved' : 'Unsolved'}${
                        isMarked ? ' · Mentioned' : ''
                      }`}
                      className={`min-h-[36px] rounded-lg font-mono-tabular text-xs font-bold border relative flex items-center justify-center transition-colors ${
                        isCurrent
                          ? 'border-emerald-950 ring-2 ring-emerald-700 bg-emerald-950 text-white'
                          : isMarked
                          ? 'border-amber-400 bg-amber-100 text-amber-950'
                          : isSolved
                          ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {a.number}
                      {isMarked && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-600 border border-white"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>

        {/* Submit Paper Confirmation Modal */}
        {confirmSubmitOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Submit Mock Examination?
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Verify your attempt summary before finalizing. Incorrect answers will also be saved automatically to your Mistake Notebook for revision.
              </p>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-emerald-950">
                    {runnerStats.solved}
                  </p>
                  <p className="text-emerald-800">Solved</p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-slate-900">
                    {runnerStats.unsolved}
                  </p>
                  <p className="text-slate-600">Unsolved</p>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5">
                  <p className="font-mono-tabular text-lg font-extrabold text-amber-950">
                    {runnerStats.marked}
                  </p>
                  <p className="text-amber-800">Flagged</p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Return to Paper
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFinishMcqExam()}
                  className="min-h-[40px] rounded-xl bg-emerald-900 px-5 text-xs font-bold text-white hover:bg-emerald-950 disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Confirm & Submit'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Accidental Exit Guard Modal */}
        {confirmExitOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Leave Active Examination?
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your progress ({runnerStats.solved}/{runnerStats.total} answered) is saved locally on this browser so you can resume later, or you can discard this draft.
              </p>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmExitOpen(false)}
                  className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Stay in Exam
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearSavedDraft(selectedExam.id);
                    setConfirmExitOpen(false);
                    setStage('lobby');
                  }}
                  className="min-h-[40px] rounded-xl border border-rose-300 px-4 text-xs font-bold text-rose-700 hover:bg-rose-50"
                >
                  Discard &amp; Exit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmExitOpen(false);
                    setStage('lobby');
                  }}
                  className="min-h-[40px] rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  Save Draft &amp; Exit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // STAGE 3B: IN-APP HTML EXAM VIEWER (SEAMLESS INSIDE APP)
  if (stage === 'html-runner' && selectedExam) {
    return (
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 py-4 space-y-3">
        <div className="rounded-2xl border border-emerald-900/20 bg-emerald-950 text-white p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setStage('lobby')}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              Exit
            </button>
            <div className="min-w-0">
              <p className="text-[11px] text-emerald-300 font-semibold truncate">
                Candidate: {studentNameInput} · In-App Interactive Paper
              </p>
              <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {selectedExam.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 font-mono-tabular text-xs font-bold text-emerald-100">
              <Clock className="w-3.5 h-3.5" />
              {formatTimerClock(remainingSeconds)}
            </span>
            <button
              type="button"
              onClick={() => setHtmlScoreModalOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-300"
            >
              <FileCheck2 className="w-4 h-4" />
              Finish &amp; Record Score
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <iframe
            title={selectedExam.title}
            srcDoc={selectedExam.htmlContent}
            sandbox="allow-scripts allow-forms"
            className="w-full h-[78vh] min-h-[540px] bg-white border-0"
          />
        </div>

        {htmlScoreModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleRecordHtmlCompletion}
              className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl"
            >
              <h2 className="font-display text-lg font-bold text-slate-900">
                Record Your HTML Test Score
              </h2>
              <p className="text-xs text-slate-600">
                Enter how many MCQs you scored right out of {selectedExam.questionCount} to update your official Rank and MDCAT /180 Prediction.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Correct Answers (0 – {selectedExam.questionCount})
                </label>
                <input
                  type="number"
                  min={0}
                  max={selectedExam.questionCount}
                  required
                  value={htmlSelfCorrectCount}
                  onChange={(e) =>
                    setHtmlSelfCorrectCount(
                      Math.min(selectedExam.questionCount, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono-tabular"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setHtmlScoreModalOpen(false)}
                  className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Continue Test
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] rounded-xl bg-emerald-900 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-950 disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save & View Rank'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // STAGE 4: RESULT & AI WRONG/RIGHT REVIEW
  if (stage === 'result' && activeAttempt) {
    const examForReview =
      exams.find((e) => e.id === activeAttempt.examId) || selectedExam || null;
    const examRank = getRankForExamAttempt(activeAttempt, attempts, leaderboardOverrides);
    const matchedCertificate =
      activeCertificate && activeCertificate.attemptId === activeAttempt.id
        ? activeCertificate
        : myCertificates.find((c) => c.attemptId === activeAttempt.id) || null;

    const reviewQuestions = examForReview
      ? examForReview.questions
          .map((q, idx) => ({
            q,
            idx,
            ans: activeAttempt.answers[idx] || {
              number: q.number,
              selectedIndex: null,
              correctIndex: q.correctIndex,
              markedForReview: false,
            },
          }))
          .filter(({ q, ans }) => {
            if (reviewFilter === 'wrong') {
              return ans.selectedIndex !== null && ans.selectedIndex !== q.correctIndex;
            }
            if (reviewFilter === 'correct') return ans.selectedIndex === q.correctIndex;
            if (reviewFilter === 'marked') return ans.markedForReview;
            if (reviewFilter === 'unanswered') return ans.selectedIndex === null;
            return true;
          })
      : [];

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStage('lobby')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Mock Exams &amp; Leaderboard
          </button>
        </div>

        {/* Result Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-6 sm:p-9 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-emerald-300">
                OFFICIAL SCORECARD · {activeAttempt.studentName.toUpperCase()}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
                {activeAttempt.examTitle}
              </h1>
            </div>
            <div className="rounded-2xl bg-amber-400/95 text-emerald-950 px-5 py-3 text-center shrink-0">
              <p className="text-[11px] font-bold uppercase tracking-wide">
                Predicted Future MDCAT
              </p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-extrabold">
                {myPrediction.predictedScore180 || activeAttempt.predictedMdcat180} / 180
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <p className="text-xs text-emerald-200">Total Score</p>
              <p className="font-mono-tabular text-2xl font-bold mt-1">
                {activeAttempt.scoreOutOfTotal} / {activeAttempt.totalQuestions}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <p className="text-xs text-emerald-200">Accuracy</p>
              <p className="font-mono-tabular text-2xl font-bold mt-1">
                {activeAttempt.percentage}%
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <p className="text-xs text-emerald-200">Paper Rank</p>
              {examRank.hiddenFromLeaderboard ? (
                <p className="text-xs font-bold text-amber-200 mt-2">
                  Hidden on Leaderboard
                </p>
              ) : (
                <p className="font-mono-tabular text-2xl font-bold text-amber-300 mt-1">
                  #{examRank.rank}{' '}
                  <span className="text-xs font-normal text-emerald-200">
                    of {examRank.totalParticipants}
                  </span>
                </p>
              )}
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <p className="text-xs text-emerald-200">Correct / Wrong</p>
              <p className="font-mono-tabular text-xl font-bold mt-1">
                {activeAttempt.correctCount} ✓ · {activeAttempt.wrongCount} ✕
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
              <p className="text-xs text-emerald-200">Time Taken</p>
              <p className="font-mono-tabular text-xl font-bold mt-1">
                {formatTimerClock(activeAttempt.durationSeconds)}
              </p>
            </div>
          </div>

          {activeAttempt.subjectBreakdown.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
              {activeAttempt.subjectBreakdown.map((sb) => (
                <div key={sb.subject} className="rounded-xl bg-white/10 px-3.5 py-2.5 text-xs">
                  <p className="font-semibold text-white truncate">{sb.subject}</p>
                  <p className="font-mono-tabular text-emerald-200 mt-0.5">
                    {sb.correct}/{sb.total} ({sb.accuracy}%)
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Verified Academic Certificate Banner */}
        <section className="rounded-2xl border-2 border-amber-300 bg-[#FCFBF7] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-emerald-950">
                  Verified Academic Certificate
                </h2>
                {matchedCertificate && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      matchedCertificate.status === 'revoked'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {matchedCertificate.status === 'revoked' ? 'Revoked' : 'QR Verified'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-600">
                {matchedCertificate
                  ? `Credential ID ${matchedCertificate.id} issued for ${matchedCertificate.scoreOutOfTotal}/${matchedCertificate.totalQuestions} (${matchedCertificate.percentage}%).`
                  : 'Generate and preview your official Ivory, Emerald & Gold A4 certificate with live QR verification.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {matchedCertificate ? (
              <>
                <button
                  type="button"
                  onClick={() => setPreviewCertificate(matchedCertificate)}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-800 bg-white px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-50"
                >
                  <Award className="w-4 h-4 text-amber-600" />
                  Preview Certificate &amp; QR
                </button>
                <button
                  type="button"
                  onClick={() => void downloadCertificatePdf(matchedCertificate)}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Download className="w-4 h-4" />
                  Download A4 PDF
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const cert = await issueVerifiedCertificate(activeAttempt);
                    setActiveCertificate(cert);
                    setPreviewCertificate(cert);
                  } catch (err) {
                    showToast(
                      'Certificate failed',
                      'error',
                      err instanceof Error ? err.message : undefined
                    );
                  }
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-950"
              >
                <Award className="w-4 h-4 text-amber-300" />
                Issue Verified Certificate
              </button>
            )}
          </div>
        </section>

        <CertificateModal
          certificate={previewCertificate}
          onClose={() => setPreviewCertificate(null)}
        />

        {/* Detailed Question Review + AI Wrong/Right Explainer */}
        {examForReview && examForReview.mode === 'mcq' && examForReview.questions.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-600" aria-hidden="true" />
                  Answer Key Review &amp; AI Mistake Analysis
                </h2>
                <p className="text-xs text-slate-600">
                  Click &ldquo;Ask AI Why Wrong &amp; Why Right&rdquo; on any question for an instant personalized explanation.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
                {(
                  [
                    { id: 'wrong', label: `Wrong (${activeAttempt.wrongCount})` },
                    { id: 'unanswered', label: 'Skipped' },
                    { id: 'marked', label: 'Mentioned' },
                    { id: 'correct', label: `Correct (${activeAttempt.correctCount})` },
                    { id: 'all', label: `All (${examForReview.questions.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReviewFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      reviewFilter === tab.id
                        ? 'bg-white text-emerald-950 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {reviewQuestions.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
                No questions match this filter. Switch tabs above to inspect other questions.
              </div>
            ) : (
              <div className="space-y-4">
                {reviewQuestions.map(({ q, idx, ans }) => {
                  const isCorrect = ans.selectedIndex === q.correctIndex;
                  const isSkipped = ans.selectedIndex === null;
                  const aiState = aiExplanations[idx];

                  return (
                    <article
                      key={`${q.number}_${idx}`}
                      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 font-semibold">
                          <span className="font-mono-tabular text-slate-900">Q{q.number}</span>
                          <span>·</span>
                          <span className="text-emerald-800">{q.subject}</span>
                          <span>·</span>
                          {isCorrect ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Correct
                            </span>
                          ) : isSkipped ? (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Unanswered
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-700">
                              <XCircle className="w-3.5 h-3.5" />
                              Wrong Answer
                            </span>
                          )}
                          {ans.markedForReview && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <Flag className="w-3 h-3" />
                                Mentioned
                              </span>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={aiState?.loading}
                          onClick={() => void handleAskAiExplain(idx, examForReview, activeAttempt)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-950 disabled:opacity-60"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          {aiState?.loading
                            ? 'Analyzing with AI...'
                            : aiState?.whyRight
                            ? 'Refresh AI Explanation'
                            : 'Ask AI Why Wrong & Why Right'}
                        </button>
                      </div>

                      <p className="text-sm sm:text-base font-semibold text-slate-900">{q.question}</p>

                      {ans.note && (
                        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                          Your note: {ans.note}
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                        {q.options.map((opt, oIdx) => {
                          const isRightOpt = oIdx === q.correctIndex;
                          const isStudentWrongOpt = !isCorrect && ans.selectedIndex === oIdx;
                          return (
                            <div
                              key={oIdx}
                              className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                                isRightOpt
                                  ? 'border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold'
                                  : isStudentWrongOpt
                                  ? 'border-rose-400 bg-rose-50 text-rose-950 font-semibold'
                                  : 'border-slate-200 bg-slate-50/40 text-slate-700'
                              }`}
                            >
                              <span>
                                {String.fromCharCode(65 + oIdx)}) {opt}
                              </span>
                              {isRightOpt && (
                                <span className="text-[11px] font-bold text-emerald-800 shrink-0">
                                  ✓ Correct Key
                                </span>
                              )}
                              {isStudentWrongOpt && (
                                <span className="text-[11px] font-bold text-rose-700 shrink-0">
                                  ✕ Your Choice
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {q.explanation && (
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
                          <strong>Key Note:</strong> {q.explanation}
                        </p>
                      )}

                      {aiState?.error && (
                        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                          {aiState.error}
                        </p>
                      )}

                      {aiState && !aiState.loading && aiState.whyRight && (
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-4 space-y-2.5 text-xs sm:text-sm">
                          <p className="font-bold text-emerald-950 flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-amber-600" />
                            MDCAT Blaze AI Explanation
                          </p>
                          {aiState.whyWrong && (
                            <p className="text-rose-900 leading-relaxed">
                              <strong>Why your answer was wrong / trap:</strong> {aiState.whyWrong}
                            </p>
                          )}
                          <p className="text-emerald-950 leading-relaxed">
                            <strong>Why Option {String.fromCharCode(65 + q.correctIndex)} is right:</strong>{' '}
                            {aiState.whyRight}
                          </p>
                          {aiState.keyTakeaway && (
                            <p className="text-amber-900 font-medium leading-relaxed">
                              <strong>Exam Takeaway:</strong> {aiState.keyTakeaway}
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  // STAGE 1: PORTAL LOBBY (PREDICTOR + EXAMS + RANKS + HISTORY)
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {/* Hero + MDCAT /180 Score Predictor */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-6 sm:p-9">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Target className="w-4 h-4" aria-hidden="true" />
              <span>MDCAT BLAZE · MOCK EXAMS &amp; SCORE PREDICTOR</span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white">
              Full-Length 180-MCQ Tests &amp; AI Review Portal
            </h1>
            <p className="text-sm text-emerald-100/90 leading-relaxed max-w-2xl">
              Attempt timed 5–180 MCQ papers converted directly from Google Drive papers &amp; keys, open interactive HTML tests inside the app, earn ranks, and predict your future MDCAT score out of 180.
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-1">
              <p className="text-[11px] font-semibold text-amber-300 uppercase tracking-wide">
                Predicted MDCAT Score
              </p>
              <p className="font-mono-tabular text-3xl font-extrabold text-white">
                {myAttempts.length > 0 ? `${myPrediction.predictedScore180}` : '—'}
                <span className="text-base font-semibold text-emerald-200"> / 180</span>
              </p>
              <p className="text-[11px] text-emerald-100/80">
                {myAttempts.length > 0
                  ? `${myPrediction.confidenceLabel} (${myPrediction.rangeLow180}–${myPrediction.rangeHigh180})`
                  : 'Attempt a quiz to unlock prediction'}
              </p>
            </div>

            <div className="rounded-2xl bg-white/10 border border-white/15 p-4 space-y-1">
              <p className="text-[11px] font-semibold text-emerald-200 uppercase tracking-wide">
                Your Portal Rank
              </p>
              <p className="font-mono-tabular text-3xl font-extrabold text-amber-300">
                {myRankRow ? `#${myRankRow.rank}` : '—'}
              </p>
              <p className="text-[11px] text-emerald-100/80">
                {myRankRow
                  ? `Out of ${rankings.length} ranked students · Avg ${myPrediction.avgPercentage}%`
                  : `${myAttempts.length} tests completed`}
              </p>
            </div>
          </div>
        </div>

        {myPrediction.subjectReadiness.length > 0 && (
          <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-2 sm:grid-cols-5 gap-3">
            {myPrediction.subjectReadiness.map((sr) => (
              <div key={sr.subject} className="rounded-xl bg-white/10 px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-white truncate">{sr.subject}</p>
                <p className="font-mono-tabular text-emerald-200 mt-0.5">
                  {sr.accuracy}% accuracy ({sr.correct}/{sr.total})
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Verified Certificates Strip */}
      {myCertificates.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-[#FCFBF7] p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-emerald-950 flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-600" />
              My Verified Certificates ({myCertificates.length})
            </h2>
            <span className="text-xs text-slate-500">
              Automatically earned from completed mock papers
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {myCertificates.slice(0, 6).map((cert) => (
              <div
                key={cert.id}
                className="rounded-xl border border-emerald-900/15 bg-white p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-tabular font-semibold text-slate-500 truncate">
                      {cert.id}
                    </span>
                    <span
                      className={`font-bold px-2 py-0.5 rounded-full ${
                        cert.status === 'revoked'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {cert.status === 'revoked' ? 'Revoked' : 'Verified'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 line-clamp-1">{cert.examTitle}</p>
                  <p className="text-xs font-mono-tabular text-emerald-800 font-semibold">
                    {cert.scoreOutOfTotal}/{cert.totalQuestions} ({cert.percentage}%)
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewCertificate(cert)}
                    className="flex-1 min-h-[36px] rounded-lg border border-emerald-800/30 bg-emerald-50/70 px-3 text-xs font-bold text-emerald-950 hover:bg-emerald-100"
                  >
                    Preview &amp; QR
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadCertificatePdf(cert)}
                    className="min-h-[36px] inline-flex items-center justify-center rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    title="Download A4 PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Published Exams & HTML Interactive Papers */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Available Mock Exams &amp; Quizzes ({exams.length})
            </h2>
            <p className="text-xs text-slate-600">
              Enter your name, complete one-by-one MCQs or interactive HTML tests inside the app, and review mistakes with AI.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
            ))}
          </div>
        ) : exams.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="font-display text-base font-bold text-slate-900">
              No mock exams published yet
            </p>
            <p className="text-xs text-slate-500">
              Once the administrator uploads a Google Drive paper or HTML quiz, it will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {exams.map((exam) => {
              const myBest = myAttempts
                .filter((a) => a.examId === exam.id)
                .sort((a, b) => b.percentage - a.percentage)[0];
              return (
                <article
                  key={exam.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 hover:border-emerald-300 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-emerald-800">
                        {exam.mode === 'html' ? (
                          <Code2 className="w-4 h-4 text-amber-600" />
                        ) : (
                          <Sparkles className="w-4 h-4 text-amber-600" />
                        )}
                        {exam.mode === 'html' ? 'In-App HTML Paper' : 'AI MCQ Paper'}
                      </span>
                      <span className="font-mono-tabular text-slate-500">
                        {exam.questionCount} MCQs · {exam.timerMinutes}m
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-slate-900">
                      {exam.title}
                    </h3>

                    <p className="text-xs text-slate-600 line-clamp-2">
                      {exam.description || exam.subjects}
                    </p>

                    {myBest && (
                      <p className="text-xs font-semibold font-mono-tabular text-emerald-700">
                        Your Best: {myBest.scoreOutOfTotal}/{myBest.totalQuestions} ({myBest.percentage}%)
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenExamGate(exam)}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-emerald-950 transition-colors"
                  >
                    {exam.mode === 'html' ? 'Open In-App Paper' : 'Attempt Exam'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Leaderboard & Personal Progress History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-600" aria-hidden="true" />
              Overall Student Rank Leaderboard
            </h2>
            <span className="text-xs font-mono-tabular text-slate-500">
              {rankings.length} ranked
            </span>
          </div>

          {rankings.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Be the first student to complete a mock test and claim Rank #1.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-3">Rank</th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3 text-right">Tests</th>
                    <th className="py-2 pr-3 text-right">Avg %</th>
                    <th className="py-2 text-right">Predicted /180</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rankings.slice(0, 20).map((row) => {
                    const isMe = row.studentUid === firebaseUser.uid;
                    return (
                      <tr
                        key={row.studentUid}
                        className={isMe ? 'bg-emerald-50/70 font-semibold' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-2.5 pr-3 font-mono-tabular font-bold text-emerald-900">
                          #{row.rank}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-900">
                          {row.studentName} {isMe ? '(You)' : ''}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-600">
                          {row.attemptsCount}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-700">
                          {row.avgPercentage}%
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular font-bold text-amber-700">
                          {row.predictedMdcat180} / 180
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            Your Attempt History ({myAttempts.length})
          </h2>

          {myAttempts.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Award className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-500">
                Your completed tests, ranks, and AI mistake reviews will be saved here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
              {myAttempts.map((att) => (
                <li key={att.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {att.examTitle}
                    </p>
                    <p className="text-xs font-mono-tabular text-slate-500">
                      {att.scoreOutOfTotal}/{att.totalQuestions} ({att.percentage}%) · Predicted{' '}
                      {att.predictedMdcat180}/180 · {formatTimestampWithTime(att.createdAt)}
                    </p>
                  </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAttempt(att);
                        const matchCert =
                          myCertificates.find((c) => c.attemptId === att.id) || null;
                        setActiveCertificate(matchCert);
                        setReviewFilter(att.wrongCount > 0 ? 'wrong' : 'all');
                        setAiExplanations({});
                        setStage('result');
                      }}
                      className="min-h-[36px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 shrink-0"
                    >
                      Review
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <CertificateModal
          certificate={previewCertificate}
          onClose={() => setPreviewCertificate(null)}
        />
      </div>
    );
  }
