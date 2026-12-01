import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Layers,
  NotebookPen,
  Play,
  RotateCcw,
  Target,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { submitPracticeSession, subscribePublishedPracticeMcqs } from '../lib/practiceService';
import { MDCAT_CORE_SUBJECTS, formatTimerClock } from '../lib/validation';
import type {
  AppView,
  FlashcardDifficulty,
  PracticeMcqItem,
} from '../types/library';
import { MdcatExamPortal } from './MdcatExamPortal';

interface PracticePortalViewProps {
  initialTab?: 'drills' | 'exams';
  initialSubject?: string;
  initialChapter?: string;
  initialExamId?: string | null;
  onConsumeInitialExam?: () => void;
  onNavigate: (view: AppView) => void;
  onOpenLearningModule: (tab: 'flashcards' | 'mistakes' | 'simulator' | 'doubts' | 'weakness') => void;
  onRunnerActiveChange?: (active: boolean) => void;
}

export function PracticePortalView({
  initialTab = 'drills',
  initialSubject = 'All',
  initialChapter = 'All',
  initialExamId,
  onConsumeInitialExam,
  onNavigate,
  onOpenLearningModule,
  onRunnerActiveChange,
}: PracticePortalViewProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const [modeTab, setModeTab] = useState<'drills' | 'exams'>(
    initialExamId ? 'exams' : initialTab
  );
  const [mcqs, setMcqs] = useState<PracticeMcqItem[]>([]);
  const [subjectFilter, setSubjectFilter] = useState(initialSubject);
  const [chapterFilter, setChapterFilter] = useState(initialChapter);
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | FlashcardDifficulty>('All');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [timedMode, setTimedMode] = useState<boolean>(true);

  const [activeDrill, setActiveDrill] = useState<PracticeMcqItem[] | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [drillResult, setDrillResult] = useState<{
    questions: PracticeMcqItem[];
    answers: Record<string, number>;
    correctCount: number;
    wrongCount: number;
    accuracy: number;
    mistakesSaved: number;
    durationSeconds: number;
  } | null>(null);

  useEffect(() => {
    if (initialExamId) setModeTab('exams');
  }, [initialExamId]);

  useEffect(() => {
    setSubjectFilter(initialSubject);
    setChapterFilter(initialChapter);
  }, [initialSubject, initialChapter]);

  useEffect(() => {
    if (!firebaseUser) {
      setMcqs([]);
      return;
    }
    const unsub = subscribePublishedPracticeMcqs(setMcqs);
    return () => unsub();
  }, [firebaseUser]);

  useEffect(() => {
    if (!activeDrill) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeDrill]);

  const availableChapters = useMemo(() => {
    const set = new Set<string>();
    for (const m of mcqs) {
      if (subjectFilter === 'All' || m.subject === subjectFilter) {
        if (m.chapter) set.add(m.chapter);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mcqs, subjectFilter]);

  const matchingPool = useMemo(() => {
    return mcqs.filter((m) => {
      if (subjectFilter !== 'All' && m.subject !== subjectFilter) return false;
      if (chapterFilter !== 'All' && m.chapter !== chapterFilter) return false;
      if (difficultyFilter !== 'All' && m.difficulty !== difficultyFilter) return false;
      return true;
    });
  }, [mcqs, subjectFilter, chapterFilter, difficultyFilter]);

  const handleStartDrill = () => {
    if (matchingPool.length === 0) {
      showToast('No MCQs match those filters yet', 'info', 'Try All Chapters or launch Mock Exams.');
      return;
    }
    const shuffled = [...matchingPool].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, Math.min(questionCount, shuffled.length));
    setActiveDrill(chosen);
    setCurrentIdx(0);
    setAnswers({});
    setElapsedSeconds(0);
    setDrillResult(null);
  };

  const handleSubmitDrill = async () => {
    if (!firebaseUser || !activeDrill || submitting) return;
    setSubmitting(true);
    try {
      const summary = await submitPracticeSession({
        studentUid: firebaseUser.uid,
        studentName: profile?.fullName || firebaseUser.displayName || 'Student',
        subjectFilter,
        chapterFilter,
        difficultyFilter,
        questions: activeDrill,
        answers,
        durationSeconds: elapsedSeconds,
      });
      setDrillResult({
        questions: activeDrill,
        answers,
        correctCount: summary.correctCount,
        wrongCount: summary.wrongCount,
        accuracy: summary.accuracy,
        mistakesSaved: summary.mistakesSaved,
        durationSeconds: elapsedSeconds,
      });
      setActiveDrill(null);
      showToast(
        `Drill Complete: ${summary.accuracy}% Accuracy`,
        'success',
        summary.mistakesSaved > 0
          ? `${summary.mistakesSaved} wrong question(s) added automatically to your Mistake Notebook.`
          : 'Zero mistakes logged in this drill!'
      );
    } catch (err) {
      showToast('Could not save drill', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Unified Practice Mode Header */}
      <div className="rounded-2xl border border-emerald-950/15 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          {!activeDrill && (
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Home
            </button>
          )}
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-800">
            Practice Hub
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            MDCAT Practice Drills &amp; Mock Exams
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Train chapter-by-chapter with instant mistake capture or enter full timed Mock Exam mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModeTab('drills')}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
              modeTab === 'drills'
                ? 'bg-emerald-900 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-emerald-50'
            }`}
          >
            <Target className="w-4 h-4" />
            Practice MCQ Drills ({mcqs.length})
          </button>
          <button
            type="button"
            onClick={() => setModeTab('exams')}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
              modeTab === 'exams'
                ? 'bg-emerald-900 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-emerald-50'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            Mock Exam Simulator
          </button>
        </div>
      </div>

      {modeTab === 'exams' ? (
        <MdcatExamPortal
          initialExamId={initialExamId}
          onConsumeInitialExam={onConsumeInitialExam}
          onNavigate={onNavigate}
          onRunnerActiveChange={onRunnerActiveChange}
        />
      ) : activeDrill ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
            <div className="text-xs font-semibold text-slate-600">
              <span className="text-emerald-900 font-bold">
                Question {currentIdx + 1} / {activeDrill.length}
              </span>
              <span> · </span>
              <span>{activeDrill[currentIdx].subject}</span>
              <span> · </span>
              <span>{activeDrill[currentIdx].chapter}</span>
              <span> · </span>
              <span>{activeDrill[currentIdx].difficulty}</span>
            </div>
            <div className="flex items-center gap-2.5">
              {timedMode && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 font-mono-tabular text-xs font-bold text-emerald-900">
                  <Clock className="w-3.5 h-3.5" />
                  {formatTimerClock(elapsedSeconds)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setActiveDrill(null)}
                className="text-xs font-bold text-rose-700 hover:underline"
              >
                End Early
              </button>
            </div>
          </div>

          <p className="text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
            {activeDrill[currentIdx].question}
          </p>

          {activeDrill[currentIdx].imageUrl && (
            <img
              src={activeDrill[currentIdx].imageUrl}
              alt={activeDrill[currentIdx].chapter}
              className="max-h-60 rounded-xl border border-slate-200 object-contain bg-slate-50 p-1"
            />
          )}

          <div className="space-y-2.5">
            {activeDrill[currentIdx].options.map((opt, idx) => {
              const qId = activeDrill[currentIdx].id;
              const selected = answers[qId] === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setAnswers((prev) => ({ ...prev, [qId]: idx }))}
                  className={`w-full min-h-[48px] text-left rounded-xl border px-4 py-3 text-sm flex items-start gap-3 transition-colors ${
                    selected
                      ? 'border-emerald-800 bg-emerald-50 text-emerald-950 font-semibold ring-1 ring-emerald-800'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono-tabular font-bold shrink-0">
                    {String.fromCharCode(65 + idx)})
                  </span>
                  <span className="flex-1">{opt}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-bold text-slate-700 disabled:opacity-40"
            >
              Previous
            </button>
            <div className="flex items-center gap-2">
              {currentIdx < activeDrill.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIdx((i) => i + 1)}
                  className="min-h-[42px] rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  Next Question
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitDrill()}
                  className="min-h-[42px] rounded-xl bg-amber-400 px-5 text-xs font-extrabold text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Submit Practice Drill'}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : drillResult ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Drill Complete
              </p>
              <h2 className="font-display text-2xl font-extrabold text-slate-900">
                Score: {drillResult.correctCount} / {drillResult.questions.length} ({drillResult.accuracy}%)
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Duration: {formatTimerClock(drillResult.durationSeconds)}
                {drillResult.mistakesSaved > 0
                  ? ` · ${drillResult.mistakesSaved} wrong question(s) logged to Mistake Notebook`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenLearningModule('mistakes')}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <NotebookPen className="w-4 h-4" />
                Open Mistake Notebook
              </button>
              <button
                type="button"
                onClick={() => setDrillResult(null)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900"
              >
                <RotateCcw className="w-4 h-4" />
                New Drill
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {drillResult.questions.map((q, idx) => {
              const sel = drillResult.answers[q.id];
              const isRight = sel === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className={`rounded-2xl border p-4 space-y-2 bg-white ${
                    isRight ? 'border-emerald-200' : 'border-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">
                      Q{idx + 1} · {q.subject} · {q.chapter}
                    </span>
                    <span className={isRight ? 'text-emerald-700' : 'text-rose-700'}>
                      {isRight ? 'Correct' : 'Incorrect'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{q.question}</p>
                  <p className="text-xs text-emerald-900 font-semibold">
                    Correct Option: {String.fromCharCode(65 + q.correctIndex)}){' '}
                    {q.options[q.correctIndex]}
                    {!isRight && typeof sel === 'number'
                      ? ` · You chose ${String.fromCharCode(65 + sel)}`
                      : ''}
                  </p>
                  {q.explanation && (
                    <p className="text-xs text-slate-600 leading-relaxed">{q.explanation}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Drill Builder */}
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Custom Chapter-Wise Practice Drill
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Subject</label>
                <select
                  value={subjectFilter}
                  onChange={(e) => {
                    setSubjectFilter(e.target.value);
                    setChapterFilter('All');
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="All">All Subjects (Mixed)</option>
                  {MDCAT_CORE_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Chapter</label>
                <select
                  value={chapterFilter}
                  onChange={(e) => setChapterFilter(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="All">All Chapters</option>
                  {availableChapters.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Difficulty</label>
                <select
                  value={difficultyFilter}
                  onChange={(e) =>
                    setDifficultyFilter(e.target.value as 'All' | FlashcardDifficulty)
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="All">All Difficulties</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Difficult">Difficult</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Questions Count
                </label>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  {[5, 10, 20, 30, 50].map((n) => (
                    <option key={n} value={n}>
                      {n} MCQs
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={timedMode}
                onChange={(e) => setTimedMode(e.target.checked)}
                className="rounded border-slate-300 text-emerald-800"
              />
              Track elapsed time for speed &amp; weakness analytics
            </label>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
              <span className="text-xs font-semibold text-slate-600">
                Available matching MCQs: <strong className="text-emerald-900">{matchingPool.length}</strong>
              </span>
              <button
                type="button"
                onClick={handleStartDrill}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900"
              >
                <Play className="w-4 h-4" />
                Start Practice Drill
              </button>
            </div>
          </div>

          {/* Learning Intelligence Shortcuts */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Connected Learning Tools
            </h3>
            <div className="space-y-2">
              {[
                {
                  tab: 'mistakes' as const,
                  icon: NotebookPen,
                  title: 'Mistake Notebook',
                  sub: 'Retry every missed practice & exam MCQ',
                },
                {
                  tab: 'flashcards' as const,
                  icon: Layers,
                  title: 'Smart Flashcards',
                  sub: 'Spaced-repetition chapter active recall',
                },
                {
                  tab: 'weakness' as const,
                  icon: Brain,
                  title: 'AI Weakness Detector',
                  sub: 'Identify weak chapters & get revision plan',
                },
                {
                  tab: 'doubts' as const,
                  icon: HelpCircle,
                  title: 'Doubt-Solving Centre',
                  sub: 'Ask teachers about tricky questions',
                },
              ].map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onOpenLearningModule(item.tab)}
                  className="w-full text-left rounded-xl border border-slate-200 p-3 hover:border-emerald-300 hover:bg-emerald-50/50 transition-colors flex items-start gap-3"
                >
                  <item.icon className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">{item.title}</p>
                    <p className="text-[11px] text-slate-500">{item.sub}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
