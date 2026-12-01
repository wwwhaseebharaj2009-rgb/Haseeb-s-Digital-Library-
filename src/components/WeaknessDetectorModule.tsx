import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Brain,
  Download,
  Layers,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  buildWeaknessSummary,
  downloadWeaknessReportPdf,
  generateAiWeaknessPlan,
} from '../lib/weaknessService';
import type {
  AiWeaknessPlan,
  FlashcardProgress,
  MdcatExamAttempt,
  MistakeNotebookEntry,
  PracticeSessionRecord,
} from '../types/library';

interface WeaknessDetectorModuleProps {
  examAttempts: MdcatExamAttempt[];
  practiceSessions: PracticeSessionRecord[];
  mistakes: MistakeNotebookEntry[];
  flashcardProgress: Record<string, FlashcardProgress>;
  onLaunchWeakPractice: (subject: string, chapter?: string) => void;
  onLaunchWeakFlashcards: (subject: string, chapter?: string) => void;
}

export function WeaknessDetectorModule({
  examAttempts,
  practiceSessions,
  mistakes,
  flashcardProgress,
  onLaunchWeakPractice,
  onLaunchWeakFlashcards,
}: WeaknessDetectorModuleProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const studentName = profile?.fullName || firebaseUser?.displayName || 'Student';

  const report = useMemo(
    () =>
      buildWeaknessSummary({
        examAttempts,
        practiceSessions,
        mistakes,
        flashcardProgress,
      }),
    [examAttempts, practiceSessions, mistakes, flashcardProgress]
  );

  const [aiPlan, setAiPlan] = useState<AiWeaknessPlan | null>(null);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  const handleGenerateAiPlan = async () => {
    if (!report.hasData || generatingPlan) return;
    setGeneratingPlan(true);
    try {
      const plan = await generateAiWeaknessPlan({ studentName, report });
      setAiPlan(plan);
      showToast('AI Revision Schedule ready', 'success');
    } catch (err) {
      showToast(
        'Could not generate AI schedule',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setGeneratingPlan(false);
    }
  };

  if (!report.hasData) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
        <Brain className="w-10 h-10 text-emerald-800 mx-auto" />
        <h3 className="font-display text-lg font-bold text-slate-900">
          AI Weakness Detector Waiting for Your First Real Test
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
          To keep diagnostics 100% honest and accurate, we never display estimated or simulated stats. Attempt a Practice Drill or Mock Exam first—your weak subjects, chapter gaps, recurring mistakes, and AI revision plan will appear here automatically.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => onLaunchWeakPractice('Biology')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            <Target className="w-4 h-4" />
            Start First Practice Drill
          </button>
          <button
            type="button"
            onClick={() => onLaunchWeakFlashcards('Biology')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
          >
            <Layers className="w-4 h-4" />
            Revise Smart Flashcards
          </button>
        </div>
      </div>
    );
  }

  // SVG Trend Chart coordinates
  const trendPoints = report.trendPoints;
  const svgW = 520;
  const svgH = 140;
  const padX = 24;
  const padY = 18;
  const coords = trendPoints.map((pt, idx) => {
    const x =
      trendPoints.length === 1
        ? svgW / 2
        : padX + (idx / Math.max(1, trendPoints.length - 1)) * (svgW - padX * 2);
    const y = padY + ((100 - Math.max(0, Math.min(100, pt.percentage))) / 100) * (svgH - padY * 2);
    return { x, y, pt };
  });
  const polylinePath = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-5">
      {/* Verified Overview KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Verified Accuracy</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-emerald-950 mt-0.5">
            {report.overallAccuracy}%
          </p>
          <p className="text-[11px] text-emerald-800/80 mt-0.5">
            {report.totalQuestionsAttempted} MCQs attempted
          </p>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-800">Weak Chapters</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-rose-950 mt-0.5">
            {report.weakChapters.length}
          </p>
          <p className="text-[11px] text-rose-800/80 mt-0.5">Below 60% threshold</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Recurring Errors</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-amber-950 mt-0.5">
            {report.recurringMistakesCount}
          </p>
          <p className="text-[11px] text-amber-800/80 mt-0.5">
            {report.revisedMistakesCount}/{report.totalMistakes} mistakes revised
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tests Analyzed</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-slate-900 mt-0.5">
            {report.examAttemptsCount + report.practiceSessionsCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {report.examAttemptsCount} exams · {report.practiceSessionsCount} drills
          </p>
        </div>
      </div>

      {/* Action Bar: Generate AI Plan & Download PDF */}
      <div className="rounded-2xl border border-emerald-900/15 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
            Diagnostic Intelligence & Personalized Revision Plan
          </h3>
          <p className="text-xs text-slate-500">
            100% computed from your real exam attempts, practice drills, flashcards, and mistake notebook.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingPlan}
            onClick={() => void handleGenerateAiPlan()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {generatingPlan ? 'Building Schedule...' : 'Generate AI Revision Schedule'}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadWeaknessReportPdf({ studentName, report, aiPlan })
            }
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900"
          >
            <Download className="w-4 h-4" />
            Download PDF Report
          </button>
        </div>
      </div>

      {/* Subject Accuracy & Score Trend Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-800" />
            Subject-Wise Accuracy Classification
          </h4>
          {report.subjectStats.length === 0 ? (
            <p className="text-xs text-slate-500">No subject-tagged MCQ records yet.</p>
          ) : (
            <div className="space-y-3">
              {report.subjectStats.map((s) => {
                const barCls =
                  s.tier === 'Weak'
                    ? 'bg-rose-600'
                    : s.tier === 'Average'
                      ? 'bg-amber-500'
                      : 'bg-emerald-700';
                const tierCls =
                  s.tier === 'Weak'
                    ? 'text-rose-700'
                    : s.tier === 'Average'
                      ? 'text-amber-700'
                      : 'text-emerald-800';
                return (
                  <div key={s.subject} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">{s.subject}</span>
                      <span className={`font-mono-tabular font-bold ${tierCls}`}>
                        {s.accuracy}% ({s.correct}/{s.attempted}) · {s.tier}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barCls}`}
                        style={{ width: `${Math.max(4, s.accuracy)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-800" />
            Performance Progress Trend
          </h4>
          {trendPoints.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Complete timed tests or practice drills to visualize your score trajectory.
            </p>
          ) : (
            <div className="space-y-2">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-36 overflow-visible">
                {[25, 50, 75, 100].map((val) => {
                  const y = padY + ((100 - val) / 100) * (svgH - padY * 2);
                  return (
                    <g key={val}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                      />
                      <text x={2} y={y + 3} fontSize="9" fill="#64748B">
                        {val}%
                      </text>
                    </g>
                  );
                })}
                {coords.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#065F46"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polylinePath}
                  />
                )}
                {coords.map((c, idx) => (
                  <g key={idx}>
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r="4.5"
                      fill={c.pt.sourceType === 'exam' ? '#F59E0B' : '#065F46'}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <title>{`${c.pt.label}: ${c.pt.percentage}%`}</title>
                  </g>
                ))}
              </svg>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Amber dot = Mock Exam · Emerald dot = Practice Drill</span>
                <span className="font-mono-tabular font-bold text-slate-700">
                  Latest: {trendPoints[trendPoints.length - 1].percentage}%
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI Personalized Schedule (when requested) */}
      {aiPlan && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-base font-bold text-emerald-950 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              Personalized 7-Day Improvement Plan
            </h4>
            <div className="text-xs font-mono-tabular font-bold text-emerald-900">
              Daily Targets: {aiPlan.dailyTargets.mcqsPerDay} MCQs ·{' '}
              {aiPlan.dailyTargets.flashcardsPerDay} Flashcards ·{' '}
              {aiPlan.dailyTargets.revisionMinutes}m Revision
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed bg-white rounded-xl border border-amber-200 p-3.5">
            {aiPlan.overallVerdict}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {aiPlan.weeklySchedule.slice(0, 7).map((item, i) => (
              <div key={i} className="rounded-xl border border-amber-200 bg-white p-3 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                  <span>{item.day}</span>
                  <span className="font-mono-tabular text-amber-800">{item.targetMinutes} min</span>
                </div>
                <p className="text-xs font-bold text-slate-900">{item.focus}</p>
                <p className="text-[11px] text-slate-600 leading-relaxed">{item.task}</p>
              </div>
            ))}
          </div>

          {aiPlan.strategyTips.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
              {aiPlan.strategyTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Weak, Average & Strong Chapters with One-Click Targeted Practice */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[
          {
            title: 'Weak Chapters (<60%)',
            items: report.weakChapters,
            border: 'border-rose-200',
            badge: 'text-rose-700',
            empty: 'Great job—no chapters currently below 60%!',
          },
          {
            title: 'Developing Chapters (60–79%)',
            items: report.averageChapters,
            border: 'border-amber-200',
            badge: 'text-amber-700',
            empty: 'No chapters in the 60–79% band.',
          },
          {
            title: 'Strong Chapters (80%+)',
            items: report.strongChapters,
            border: 'border-emerald-200',
            badge: 'text-emerald-800',
            empty: 'Build strong chapters above 80% through timed practice.',
          },
        ].map((group) => (
          <div
            key={group.title}
            className={`rounded-2xl border ${group.border} bg-white p-4 space-y-3`}
          >
            <h4 className="font-display text-sm font-bold text-slate-900">
              {group.title} ({group.items.length})
            </h4>
            {group.items.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">{group.empty}</p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {group.items.map((ch) => (
                  <div
                    key={ch.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">{ch.chapter}</p>
                        <p className="text-[11px] text-slate-500">
                          {ch.subject} · {ch.correct}/{ch.attempted} correct
                          {ch.recurringMistakes > 0 ? ` · ${ch.recurringMistakes} recurring` : ''}
                        </p>
                      </div>
                      <span className={`font-mono-tabular text-xs font-extrabold ${group.badge}`}>
                        {ch.accuracy}%
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onLaunchWeakPractice(ch.subject, ch.chapter)}
                        className="rounded-lg bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-900"
                      >
                        Practice MCQs
                      </button>
                      <button
                        type="button"
                        onClick={() => onLaunchWeakFlashcards(ch.subject, ch.chapter)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-emerald-50"
                      >
                        Flashcards
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Recurring Mistakes Spotlight */}
      {report.recurringMistakes.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            Repeated Mistake Patterns ({report.recurringMistakes.length})
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {report.recurringMistakes.slice(0, 6).map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between font-bold text-rose-900">
                  <span>
                    {m.subject} · {m.chapter}
                  </span>
                  <span>Missed {m.wrongCount}x</span>
                </div>
                <p className="text-slate-800 line-clamp-2">{m.question}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
