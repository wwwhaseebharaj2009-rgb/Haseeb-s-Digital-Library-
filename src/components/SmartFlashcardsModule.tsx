import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  createFlashcardCollection,
  deleteFlashcardCollection,
  recordFlashcardReview,
  setFlashcardStatusExplicit,
  toggleCardInCollection,
  toggleFlashcardBookmark,
  type SpacedRepetitionRating,
} from '../lib/flashcardService';
import { MDCAT_CORE_SUBJECTS } from '../lib/validation';
import type {
  FlashcardCollection,
  FlashcardDifficulty,
  FlashcardItem,
  FlashcardProgress,
} from '../types/library';

interface SmartFlashcardsModuleProps {
  cards: FlashcardItem[];
  progressMap: Record<string, FlashcardProgress>;
  collections: FlashcardCollection[];
  initialSubject?: string;
  initialChapter?: string;
}

export function SmartFlashcardsModule({
  cards,
  progressMap,
  collections,
  initialSubject = 'All',
  initialChapter = 'All',
}: SmartFlashcardsModuleProps) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const uid = firebaseUser?.uid || '';

  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubject);
  const [chapterFilter, setChapterFilter] = useState<string>(initialChapter);
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | FlashcardDifficulty>('All');
  const [deckMode, setDeckMode] = useState<
    'all' | 'due' | 'pending' | 'studied' | 'mastered' | 'bookmarked'
  >('all');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [showNewColForm, setShowNewColForm] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  const nowMs = Date.now();

  const stats = useMemo(() => {
    let mastered = 0;
    let studied = 0;
    let dueToday = 0;
    let bookmarked = 0;

    for (const card of cards) {
      const p = progressMap[card.id];
      if (!p || p.status === 'pending') {
        dueToday += 1;
      } else {
        if (p.status === 'mastered') mastered += 1;
        else studied += 1;
        if (p.nextReviewAtMs <= nowMs) dueToday += 1;
      }
      if (p?.bookmarked) bookmarked += 1;
    }
    return {
      total: cards.length,
      mastered,
      studied,
      pending: Math.max(0, cards.length - mastered - studied),
      dueToday,
      bookmarked,
    };
  }, [cards, progressMap, nowMs]);

  const availableChapters = useMemo(() => {
    const set = new Set<string>();
    for (const c of cards) {
      if (subjectFilter === 'All' || c.subject === subjectFilter) {
        if (c.chapter) set.add(c.chapter);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cards, subjectFilter]);

  const filteredCards = useMemo(() => {
    const activeCollection =
      selectedCollectionId === 'all'
        ? null
        : collections.find((col) => col.id === selectedCollectionId) || null;
    const colIds = activeCollection ? new Set(activeCollection.cardIds) : null;

    return cards.filter((c) => {
      if (subjectFilter !== 'All' && c.subject !== subjectFilter) return false;
      if (chapterFilter !== 'All' && c.chapter !== chapterFilter) return false;
      if (difficultyFilter !== 'All' && c.difficulty !== difficultyFilter) return false;
      if (colIds && !colIds.has(c.id)) return false;

      const p = progressMap[c.id];
      const status = p?.status || 'pending';
      if (deckMode === 'due') return !p || status === 'pending' || p.nextReviewAtMs <= nowMs;
      if (deckMode === 'pending') return status === 'pending';
      if (deckMode === 'studied') return status === 'studied';
      if (deckMode === 'mastered') return status === 'mastered';
      if (deckMode === 'bookmarked') return Boolean(p?.bookmarked);
      return true;
    });
  }, [
    cards,
    subjectFilter,
    chapterFilter,
    difficultyFilter,
    selectedCollectionId,
    collections,
    progressMap,
    deckMode,
    nowMs,
  ]);

  const safeIndex = Math.min(currentIndex, Math.max(0, filteredCards.length - 1));
  const activeCard = filteredCards[safeIndex] || null;
  const activeProgress = activeCard ? progressMap[activeCard.id] : undefined;

  const advanceCard = () => {
    setFlipped(false);
    setCurrentIndex((prev) => (prev + 1 >= filteredCards.length ? 0 : prev + 1));
  };

  const handleReview = async (rating: SpacedRepetitionRating) => {
    if (!uid || !activeCard || savingReview) return;
    setSavingReview(true);
    try {
      await recordFlashcardReview(uid, activeCard.id, activeProgress, rating);
      advanceCard();
    } catch (err) {
      showToast('Could not save review', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingReview(false);
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !newColName.trim()) return;
    try {
      const colId = await createFlashcardCollection(
        uid,
        newColName.trim(),
        newColDesc.trim(),
        activeCard ? [activeCard.id] : []
      );
      setSelectedCollectionId(colId);
      setNewColName('');
      setNewColDesc('');
      setShowNewColForm(false);
      showToast('Personal flashcard collection created', 'success');
    } catch (err) {
      showToast('Failed to create collection', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Cards</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-slate-900 mt-0.5">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Daily Revision Due</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-amber-950 mt-0.5">{stats.dueToday}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Mastered</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-emerald-950 mt-0.5">{stats.mastered}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">In Progress</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-slate-900 mt-0.5">{stats.studied}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 col-span-2 sm:col-span-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bookmarked</p>
          <p className="font-mono-tabular text-2xl font-extrabold text-slate-900 mt-0.5">{stats.bookmarked}</p>
        </div>
      </div>

      {/* Filters & Daily Recommendation Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Cards' },
                { id: 'due', label: `Due Today (${stats.dueToday})` },
                { id: 'pending', label: `Pending (${stats.pending})` },
                { id: 'studied', label: `Studied (${stats.studied})` },
                { id: 'mastered', label: `Mastered (${stats.mastered})` },
                { id: 'bookmarked', label: `Bookmarked (${stats.bookmarked})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setDeckMode(tab.id);
                  setCurrentIndex(0);
                  setFlipped(false);
                }}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                  deckMode === tab.id
                    ? 'bg-emerald-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-emerald-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowNewColForm((v) => !v)}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            New Collection
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <select
            aria-label="Filter flashcards by subject"
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setChapterFilter('All');
              setCurrentIndex(0);
              setFlipped(false);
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
            aria-label="Filter flashcards by chapter"
            value={chapterFilter}
            onChange={(e) => {
              setChapterFilter(e.target.value);
              setCurrentIndex(0);
              setFlipped(false);
            }}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="All">All Chapters</option>
            {availableChapters.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter flashcards by difficulty"
            value={difficultyFilter}
            onChange={(e) => {
              setDifficultyFilter(e.target.value as 'All' | FlashcardDifficulty);
              setCurrentIndex(0);
              setFlipped(false);
            }}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="All">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Difficult">Difficult</option>
          </select>

          <select
            aria-label="Select personal collection"
            value={selectedCollectionId}
            onChange={(e) => {
              setSelectedCollectionId(e.target.value);
              setCurrentIndex(0);
              setFlipped(false);
            }}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="all">All Decks & Collections</option>
            {collections.map((col) => (
              <option key={col.id} value={col.id}>
                {col.name} ({col.cardIds.length})
              </option>
            ))}
          </select>
        </div>

        {showNewColForm && (
          <form
            onSubmit={handleCreateCollection}
            className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              required
              maxLength={100}
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="Collection title (e.g., High-Yield Enzymes)"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              maxLength={200}
              value={newColDesc}
              onChange={(e) => setNewColDesc(e.target.value)}
              placeholder="Short note (optional)"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900"
            >
              Save Collection
            </button>
          </form>
        )}

        {selectedCollectionId !== 'all' && (
          <div className="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">
            <span className="font-semibold text-slate-700">
              Viewing personal collection:{' '}
              <strong>{collections.find((c) => c.id === selectedCollectionId)?.name}</strong>
            </span>
            <button
              type="button"
              onClick={async () => {
                await deleteFlashcardCollection(uid, selectedCollectionId);
                setSelectedCollectionId('all');
                showToast('Collection removed', 'info');
              }}
              className="inline-flex items-center gap-1 text-rose-700 font-bold hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Collection
            </button>
          </div>
        )}
      </div>

      {/* Interactive Flip Card Deck */}
      {activeCard ? (
        <div className="rounded-2xl border border-emerald-950/15 bg-white shadow-sm overflow-hidden">
          {/* Card Top Bar */}
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-600 font-semibold">
              <span className="text-emerald-900 font-bold">{activeCard.subject}</span>
              <span>·</span>
              <span>{activeCard.chapter}</span>
              <span>·</span>
              <span
                className={
                  activeCard.difficulty === 'Difficult'
                    ? 'text-rose-700 font-bold'
                    : activeCard.difficulty === 'Easy'
                      ? 'text-emerald-700 font-bold'
                      : 'text-amber-700 font-bold'
                }
              >
                {activeCard.difficulty}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-slate-500 font-semibold">
                {safeIndex + 1} / {filteredCards.length}
              </span>
              <button
                type="button"
                onClick={() => void toggleFlashcardBookmark(uid, activeCard.id, activeProgress)}
                className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition-colors ${
                  activeProgress?.bookmarked
                    ? 'bg-amber-400 text-emerald-950'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-amber-50'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                {activeProgress?.bookmarked ? 'Saved' : 'Bookmark'}
              </button>
            </div>
          </div>

          {/* Flip Surface */}
          <div
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={flipped ? 'Flashcard answer view. Click to flip back.' : 'Flashcard question view. Click to reveal answer.'}
            className="cursor-pointer select-none p-6 sm:p-10 min-h-[290px] flex flex-col justify-between bg-[#FCFBF7] transition-all"
          >
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-widest text-emerald-800">
              <span>{flipped ? 'Answer & Concept Breakdown' : 'Prompt / Recall Cue'}</span>
              <span className="text-slate-500 normal-case font-semibold">Click card to flip</span>
            </div>

            <div className="my-auto py-5 space-y-4">
              {!flipped ? (
                <>
                  <h3 className="font-display text-lg sm:text-2xl font-bold text-slate-900 leading-snug">
                    {activeCard.front}
                  </h3>
                  {activeCard.imageUrl && (
                    <div className="pt-2">
                      <img
                        src={activeCard.imageUrl}
                        alt={activeCard.diagramCaption || activeCard.chapter}
                        className="max-h-60 rounded-xl border border-slate-200 object-contain bg-white p-1"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-1">
                      Correct Recall Answer
                    </p>
                    <p className="text-base sm:text-lg font-bold text-emerald-950 leading-relaxed whitespace-pre-wrap">
                      {activeCard.back}
                    </p>
                  </div>
                  {activeCard.explanation && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        High-Yield Explanation
                      </p>
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {activeCard.explanation}
                      </p>
                    </div>
                  )}
                  {activeCard.imageUrl && (
                    <div className="space-y-1">
                      <img
                        src={activeCard.imageUrl}
                        alt={activeCard.diagramCaption || activeCard.chapter}
                        className="max-h-56 rounded-xl border border-slate-200 object-contain bg-white p-1"
                      />
                      {activeCard.diagramCaption && (
                        <p className="text-[11px] text-slate-500">{activeCard.diagramCaption}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-500">
              <span>
                Status:{' '}
                <strong className="uppercase text-emerald-900">
                  {activeProgress?.status || 'pending'}
                </strong>
                {activeProgress?.intervalDays
                  ? ` · Next review in ${activeProgress.intervalDays}d`
                  : ''}
              </span>
              {collections.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>Add to deck:</span>
                  {collections.slice(0, 3).map((col) => {
                    const inside = col.cardIds.includes(activeCard.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => void toggleCardInCollection(uid, col, activeCard.id)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                          inside
                            ? 'bg-emerald-800 text-white'
                            : 'border border-slate-300 bg-white text-slate-700 hover:bg-emerald-50'
                        }`}
                      >
                        {inside ? `✓ ${col.name}` : `+ ${col.name}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Spaced Repetition Grading & Navigation Controls */}
          <div className="p-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setCurrentIndex((prev) =>
                    prev - 1 < 0 ? Math.max(0, filteredCards.length - 1) : prev - 1
                  );
                }}
                className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-emerald-950 hover:bg-amber-300"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {flipped ? 'Show Question' : 'Flip Answer'}
              </button>
              <button
                type="button"
                onClick={advanceCard}
                className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={savingReview}
                onClick={() => void handleReview('again')}
                className="min-h-[38px] rounded-xl bg-rose-50 border border-rose-200 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100"
              >
                Again (10m)
              </button>
              <button
                type="button"
                disabled={savingReview}
                onClick={() => void handleReview('hard')}
                className="min-h-[38px] rounded-xl bg-amber-50 border border-amber-200 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                Hard
              </button>
              <button
                type="button"
                disabled={savingReview}
                onClick={() => void handleReview('good')}
                className="min-h-[38px] rounded-xl bg-emerald-50 border border-emerald-200 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                Good
              </button>
              <button
                type="button"
                disabled={savingReview}
                onClick={() => void handleReview('easy')}
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3.5 text-xs font-bold text-white hover:bg-emerald-900"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mastered
              </button>
              {activeProgress?.status !== 'mastered' && (
                <button
                  type="button"
                  onClick={() =>
                    void setFlashcardStatusExplicit(uid, activeCard.id, activeProgress, 'mastered')
                  }
                  title="Mark Mastered Immediately"
                  className="min-h-[38px] rounded-xl border border-slate-300 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <Layers className="w-8 h-8 text-emerald-700 mx-auto" />
          <p className="font-display text-base font-bold text-slate-900">
            {cards.length === 0
              ? 'No flashcards published yet'
              : 'No flashcards match your selected filters'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {cards.length === 0
              ? 'Once administrators publish subject flashcards or import chapters, your daily spaced-repetition cards will appear here.'
              : 'Try switching back to All Cards or choosing a different subject/chapter filter.'}
          </p>
          {cards.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDeckMode('all');
                setSubjectFilter('All');
                setChapterFilter('All');
                setDifficultyFilter('All');
                setSelectedCollectionId('all');
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
            >
              <Plus className="w-3.5 h-3.5" />
              Show All Cards
            </button>
          )}
        </div>
      )}
    </div>
  );
}
