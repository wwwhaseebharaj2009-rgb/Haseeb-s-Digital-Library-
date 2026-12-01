import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  NotebookPen,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteMistakeEntry,
  recordMistakeRetryOutcome,
  toggleMistakeBookmark,
  toggleMistakeRevised,
} from '../lib/mistakeService';
import { MDCAT_CORE_SUBJECTS } from '../lib/validation';
import type { FlashcardDifficulty, MistakeNotebookEntry } from '../types/library';

interface MistakeNotebookModuleProps {
  mistakes: MistakeNotebookEntry[];
  initialSubject?: string;
}

export function MistakeNotebookModule({
  mistakes,
  initialSubject = 'All',
}: MistakeNotebookModuleProps) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const uid = firebaseUser?.uid || '';

  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubject);
  const [chapterFilter, setChapterFilter] = useState<string>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | FlashcardDifficulty>('All');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'unrevised' | 'revised' | 'recurring' | 'bookmarked'
  >('all');
  const [retryChoices, setRetryChoices] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = mistakes.length;
    const revised = mistakes.filter((m) => m.revised).length;
    const recurring = mistakes.filter((m) => m.wrongCount >= 2).length;
    const totalRetries = mistakes.reduce((sum, m) => sum + m.retryCount, 0);
    const totalRetryCorrect = mistakes.reduce((sum, m) => sum + m.retryCorrectCount, 0);
    const retryImprovementPct =
      totalRetries > 0 ? Math.round((totalRetryCorrect / totalRetries) * 100) : 0;
    return { total, revised, recurring, totalRetries, retryImprovementPct };
  }, [mistakes]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    for (const m of mistakes) {
      if (subjectFilter === 'All' || m.subject === subjectFilter) {
        if (m.chapter) set.add(m.chapter);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mistakes, subjectFilter]);

  const filtered = useMemo(() => {
    return mistakes.filter((m) => {
      if (subjectFilter !== 'All' && m.subject !== subjectFilter) return false;
      if (chapterFilter !== 'All' && m.chapter !== chapterFilter) return false;
      if (difficultyFilter !== 'All' && m.difficulty !== difficultyFilter) return false;
      if (statusFilter === 'unrevised' && m.revised) return false;
      if (statusFilter === 'revised' && !m.revised) return false;
      if (statusFilter === 'recurring' && m.wrongCount < 2) return false;
      if (statusFilter === 'bookmarked' && !m.bookmarked) return false;
      return true;
    });
  }, [mistakes, subjectFilter, chapterFilter, difficultyFilter, statusFilter]);

  const handleRetryAnswer = async (entry: MistakeNotebookEntry, optionIdx: number) => {
    if (!uid || busyId === entry.id) return;
    setRetryChoices((prev) => ({ ...prev, [entry.id]: optionIdx }));
    const isCorrect = optionIdx === entry.correctIndex;
    setBusyId(entry.id);
    try {
      await recordMistakeRetryOutcome(uid, entry, isCorrect);
      if (isCorrect) {
        showToast('Solved correctly on retry', 'success', 'Marked as revised in your notebook.');
      } else {
        showToast('Still missed this concept', 'info', 'Review the explanation below carefully.');
      }
    } catch (err) {
      showToast('Could not save retry', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Real Mistake Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Saved Mistakes</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-slate-900 mt-0.5">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-800">Recurring Errors</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-rose-950 mt-0.5">{stats.recurring}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Revised</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-emerald-950 mt-0.5">
            {stats.revised} / {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Retry Accuracy</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-amber-950 mt-0.5">
            {stats.totalRetries > 0 ? `${stats.retryImprovementPct}%` : '—'}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `All (${mistakes.length})` },
              { id: 'unrevised', label: `Needs Revision (${mistakes.length - stats.revised})` },
              { id: 'recurring', label: `Recurring (${stats.recurring})` },
              { id: 'revised', label: `Revised (${stats.revised})` },
              { id: 'bookmarked', label: 'Bookmarked' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-emerald-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-emerald-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            aria-label="Filter mistakes by subject"
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setChapterFilter('All');
            }}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="All">All Subjects</option>
            {MDCAT_CORE_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter mistakes by chapter"
            value={chapterFilter}
            onChange={(e) => setChapterFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="All">All Chapters</option>
            {chapters.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter mistakes by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as 'All' | FlashcardDifficulty)}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="All">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Difficult">Difficult</option>
          </select>
        </div>
      </div>

      {/* Entries List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <NotebookPen className="w-8 h-8 text-emerald-700 mx-auto" />
          <p className="font-display text-base font-bold text-slate-900">
            {mistakes.length === 0
              ? 'Your Mistake Notebook is empty'
              : 'No mistakes match these filters'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {mistakes.length === 0
              ? 'Every wrong MCQ from Practice Drills or Mock Exams is automatically captured here without duplicates so you can retry and master it.'
              : 'Adjust your subject or status filter to inspect other logged mistakes.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((entry) => {
            const retriedChoice = retryChoices[entry.id];
            const hasRetried = typeof retriedChoice === 'number';
            const originalWrongLetter =
              entry.selectedIndex >= 0 ? String.fromCharCode(65 + entry.selectedIndex) : 'Skipped';
            const correctLetter = String.fromCharCode(65 + entry.correctIndex);

            return (
              <div
                key={entry.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5"
              >
                {/* Metadata Line */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-600 font-semibold">
                    <span className="text-emerald-900 font-bold">{entry.subject}</span>
                    <span>·</span>
                    <span>{entry.chapter}</span>
                    <span>·</span>
                    <span>{entry.difficulty}</span>
                    <span>·</span>
                    <span className="text-slate-500">{entry.sourceTitle}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {entry.wrongCount >= 2 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                        <AlertTriangle className="w-3 h-3" />
                        Missed {entry.wrongCount}x
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void toggleMistakeBookmark(uid, entry)}
                      className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold ${
                        entry.bookmarked
                          ? 'bg-amber-400 text-emerald-950'
                          : 'border border-slate-200 text-slate-600 hover:bg-amber-50'
                      }`}
                    >
                      <Bookmark className="w-3 h-3" />
                      {entry.bookmarked ? 'Saved' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleMistakeRevised(uid, entry)}
                      className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold ${
                        entry.revised
                          ? 'bg-emerald-800 text-white'
                          : 'border border-slate-200 text-slate-600 hover:bg-emerald-50'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {entry.revised ? 'Revised' : 'Mark Revised'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteMistakeEntry(uid, entry.id)}
                      title="Delete mistake entry"
                      className="min-h-[30px] inline-flex items-center justify-center rounded-lg border border-slate-200 px-2 text-slate-400 hover:text-rose-700 hover:border-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Statement + Optional Question Image */}
                <p className="text-sm font-bold text-slate-900 leading-relaxed">{entry.question}</p>
                {entry.imageUrl && (
                  <img
                    src={entry.imageUrl}
                    alt={entry.chapter}
                    className="max-h-52 rounded-xl border border-slate-200 object-contain bg-slate-50 p-1"
                  />
                )}

                {/* Interactive Retry Options */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <span>Click an option to retry now</span>
                    {hasRetried && (
                      <button
                        type="button"
                        onClick={() =>
                          setRetryChoices((prev) => {
                            const copy = { ...prev };
                            delete copy[entry.id];
                            return copy;
                          })
                        }
                        className="inline-flex items-center gap-1 text-emerald-800 normal-case font-bold hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Retry Again
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {entry.options.map((opt, idx) => {
                      const letter = String.fromCharCode(65 + idx);
                      const isCorrect = idx === entry.correctIndex;
                      const isChosen = retriedChoice === idx;
                      let style =
                        'border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 text-slate-800';
                      if (hasRetried) {
                        if (isCorrect) {
                          style = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold';
                        } else if (isChosen && !isCorrect) {
                          style = 'border-rose-400 bg-rose-50 text-rose-900';
                        } else {
                          style = 'border-slate-200 bg-white text-slate-500';
                        }
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={busyId === entry.id}
                          onClick={() => void handleRetryAnswer(entry, idx)}
                          className={`min-h-[42px] text-left rounded-xl border px-3.5 py-2 text-xs transition-colors flex items-start gap-2 ${style}`}
                        >
                          <span className="font-mono-tabular font-extrabold shrink-0">{letter})</span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Comparison & Explanation */}
                <div className="rounded-xl bg-[#FCFBF7] border border-slate-200 p-3.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-semibold">
                    <span className="text-rose-700">
                      Previous Choice: <strong>{originalWrongLetter}</strong>
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-emerald-800">
                      Correct Answer: <strong>{correctLetter}</strong>
                    </span>
                    {entry.retryCount > 0 && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          Retries: {entry.retryCorrectCount}/{entry.retryCount} correct
                        </span>
                      </>
                    )}
                  </div>
                  {entry.explanation && (
                    <p className="text-slate-700 leading-relaxed pt-0.5">{entry.explanation}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
