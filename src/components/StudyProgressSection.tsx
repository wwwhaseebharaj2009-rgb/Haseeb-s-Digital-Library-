import { memo, useMemo } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Save,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { StudyTimerControls } from '../hooks/useStudyTimer';
import {
  formatStudyDuration,
  formatTimerClock,
  formatTimestamp,
  getLocalDateKey,
} from '../lib/validation';
import type { BookResource, ReadingProgress, StudySummary } from '../types/library';

interface StudyProgressSectionProps {
  books: BookResource[];
  readingProgress: ReadingProgress[];
  studySummary: StudySummary | null;
  timer: StudyTimerControls;
  onResumeBook: (book: BookResource) => void;
  onUpdateGoal: (goalMinutes: number) => void;
}

const FOCUS_PRESETS = [15, 25, 50] as const;
const DAILY_GOAL_OPTIONS = [30, 60, 90, 120] as const;

export const StudyProgressSection = memo(function StudyProgressSection({
  books,
  readingProgress,
  studySummary,
  timer,
  onResumeBook,
  onUpdateGoal,
}: StudyProgressSectionProps) {
  const today = getLocalDateKey();
  const todayMinutes =
    studySummary?.todayDate === today ? studySummary.todayMinutes : 0;
  const dailyGoalMinutes = studySummary?.dailyGoalMinutes ?? 60;
  const goalPct = Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100));

  const completedBooksCount = useMemo(
    () => readingProgress.filter((p) => p.status === 'completed').length,
    [readingProgress]
  );

  const inProgressItems = useMemo(() => {
    const bookById = new Map(books.map((b) => [b.id, b]));
    return readingProgress
      .map((prog) => ({
        prog,
        book: bookById.get(prog.bookId),
      }))
      .filter((entry): entry is { prog: ReadingProgress; book: BookResource } =>
        Boolean(entry.book && entry.book.published)
      )
      .slice(0, 4);
  }, [books, readingProgress]);

  const canSaveEarly =
    timer.mode !== 'break' && timer.elapsedSeconds >= 60 && !timer.savingSession;

  return (
    <section id="study-hub-section" className="space-y-5 scroll-mt-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Study Timer &amp; Reading Progress
          </h2>
          <p className="text-sm text-slate-600">
            Stay focused with timed study blocks and pick up any book right where you left off.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Focus Study Timer & Daily Goal */}
        <div className="lg:col-span-5 rounded-2xl border border-emerald-200 bg-white p-6 flex flex-col justify-between gap-5 shadow-2xs">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <Clock className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>
                  {timer.mode === 'focus'
                    ? `Focus Session (${timer.focusPresetMinutes}m)`
                    : timer.mode === 'break'
                    ? 'Short Break (5m)'
                    : 'Open Study Stopwatch'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => timer.setSoundEnabled(!timer.soundEnabled)}
                aria-label={timer.soundEnabled ? 'Mute timer chime' : 'Enable timer chime'}
                title={timer.soundEnabled ? 'Chime enabled' : 'Chime muted'}
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 transition-colors"
              >
                {timer.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-700" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
              </button>
            </div>

            {/* Mode & Preset Selector */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
              {FOCUS_PRESETS.map((mins) => {
                const active = timer.mode === 'focus' && timer.focusPresetMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => timer.selectFocusPreset(mins)}
                    className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-white text-emerald-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mins}m Focus
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => timer.selectMode('break')}
                className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  timer.mode === 'break'
                    ? 'bg-white text-emerald-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                5m Break
              </button>
              <button
                type="button"
                onClick={() => timer.selectMode('stopwatch')}
                className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  timer.mode === 'stopwatch'
                    ? 'bg-white text-emerald-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Stopwatch
              </button>
            </div>

            {/* Clock Face */}
            <div className="rounded-2xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 px-5 py-6 text-center text-white space-y-2">
              <p className="font-mono-tabular text-4xl sm:text-5xl font-bold tracking-tight">
                {formatTimerClock(timer.displaySeconds)}
              </p>
              <p className="text-xs text-emerald-200/90 truncate">
                {timer.linkedBook
                  ? `Studying: ${timer.linkedBook.title}`
                  : 'Open any book or run a general MDCAT study block'}
              </p>
            </div>

            {/* Primary Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={timer.toggleStartPause}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
              >
                {timer.running ? (
                  <>
                    <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{timer.elapsedSeconds > 0 ? 'Resume' : 'Start Timer'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={timer.resetTimer}
                disabled={timer.elapsedSeconds === 0 && !timer.running}
                aria-label="Reset study timer"
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Reset</span>
              </button>

              {canSaveEarly && (
                <button
                  type="button"
                  onClick={() => void timer.saveCurrentSession()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100 transition-colors"
                >
                  <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Save Session</span>
                </button>
              )}
            </div>
          </div>

          {/* Daily Goal Progress & Quick Metrics */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Target className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Today&apos;s Study Goal
              </span>
              <div className="flex items-center gap-2 font-mono-tabular">
                <span className="font-bold text-emerald-900">
                  {todayMinutes} / {dailyGoalMinutes} min
                </span>
                <select
                  aria-label="Daily study goal minutes"
                  value={dailyGoalMinutes}
                  onChange={(e) => onUpdateGoal(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  {DAILY_GOAL_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      Goal: {g}m
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="h-2.5 rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full bg-emerald-700 rounded-full transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono-tabular">
              <div className="rounded-xl bg-[#F6FAF8] px-2.5 py-2">
                <p className="text-sm font-bold text-slate-900 inline-flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  {studySummary?.streakDays ?? 0}d
                </p>
                <p className="text-[11px] text-slate-500 font-sans">Streak</p>
              </div>
              <div className="rounded-xl bg-[#F6FAF8] px-2.5 py-2">
                <p className="text-sm font-bold text-slate-900">
                  {formatStudyDuration(studySummary?.totalMinutes ?? 0)}
                </p>
                <p className="text-[11px] text-slate-500 font-sans">Total Studied</p>
              </div>
              <div className="rounded-xl bg-[#F6FAF8] px-2.5 py-2">
                <p className="text-sm font-bold text-slate-900">
                  {studySummary?.completedSessions ?? 0}
                </p>
                <p className="text-[11px] text-slate-500 font-sans">Sessions</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Reading Progress & Continue Reading Shelf */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-5 shadow-2xs">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-700" aria-hidden="true" />
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Continue Reading
                </h3>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600 font-mono-tabular">
                <span>{readingProgress.length} tracked</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-800">
                  {completedBooksCount} completed
                </span>
              </div>
            </div>

            {inProgressItems.length === 0 ? (
              <div className="py-10 text-center space-y-2.5">
                <BookOpen className="w-9 h-9 text-emerald-700/70 mx-auto" aria-hidden="true" />
                <p className="font-display text-base font-bold text-slate-900">
                  Your reading shelf is ready
                </p>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Open any PDF book, past paper, or study notes below. Your last read page,
                  completion percentage, and study minutes are saved automatically across devices.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {inProgressItems.map(({ prog, book }) => {
                  const isDone = prog.status === 'completed';
                  return (
                    <li
                      key={prog.bookId}
                      className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-emerald-800">{prog.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {isDone
                              ? 'Completed'
                              : prog.totalPages > 1
                              ? `Page ${prog.currentPage} of ${prog.totalPages}`
                              : 'In progress'}
                          </span>
                          {prog.studyMinutes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">
                                {formatStudyDuration(prog.studyMinutes)} studied
                              </span>
                            </>
                          )}
                        </div>

                        <p className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                          {book.title}
                        </p>

                        <div className="flex items-center gap-3">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isDone ? 'bg-emerald-600' : 'bg-emerald-800'
                              }`}
                              style={{ width: `${prog.percentComplete}%` }}
                            />
                          </div>
                          <span className="font-mono-tabular text-xs font-semibold text-slate-700 w-9 text-right shrink-0">
                            {prog.percentComplete}%
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-slate-400 font-mono-tabular hidden xl:inline">
                          {formatTimestamp(prog.lastReadAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onResumeBook(book)}
                          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                            isDone
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                              : 'bg-emerald-800 text-white hover:bg-emerald-900'
                          }`}
                        >
                          {isDone ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Review</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Resume</span>
                            </>
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Progress syncs automatically whenever you turn PDF pages or mark notes complete.</span>
          </div>
        </div>
      </div>
    </section>
  );
});
