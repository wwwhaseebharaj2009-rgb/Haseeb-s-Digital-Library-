import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  ClipboardCheck,
  HelpCircle,
  Layers,
  NotebookPen,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeMyFlashcardCollections,
  subscribeMyFlashcardProgress,
  subscribePublishedFlashcards,
} from '../lib/flashcardService';
import { subscribeMyMistakes } from '../lib/mistakeService';
import { subscribeMyPracticeSessions } from '../lib/practiceService';
import { subscribeMyDoubts } from '../lib/doubtService';
import { subscribeAllExamAttempts } from '../lib/examService';
import type {
  AppView,
  FlashcardCollection,
  FlashcardItem,
  FlashcardProgress,
  LearningModuleTab,
  MdcatExamAttempt,
  MistakeNotebookEntry,
  PracticeSessionRecord,
  StudentDoubt,
} from '../types/library';
import { DoubtSolvingModule } from './DoubtSolvingModule';
import { MdcatExamPortal } from './MdcatExamPortal';
import { MistakeNotebookModule } from './MistakeNotebookModule';
import { SmartFlashcardsModule } from './SmartFlashcardsModule';
import { WeaknessDetectorModule } from './WeaknessDetectorModule';

interface LearningCentreViewProps {
  initialModule?: LearningModuleTab;
  initialSubject?: string;
  initialChapter?: string;
  onNavigate: (view: AppView) => void;
  onLaunchWeakPractice: (subject: string, chapter?: string) => void;
  onRunnerActiveChange?: (active: boolean) => void;
}

export function LearningCentreView({
  initialModule = 'flashcards',
  initialSubject = 'All',
  initialChapter = 'All',
  onNavigate,
  onLaunchWeakPractice,
  onRunnerActiveChange,
}: LearningCentreViewProps) {
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid || '';

  const [activeTab, setActiveTab] = useState<LearningModuleTab>(initialModule);
  const [flashSubject, setFlashSubject] = useState(initialSubject);
  const [flashChapter, setFlashChapter] = useState(initialChapter);

  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, FlashcardProgress>>({});
  const [collections, setCollections] = useState<FlashcardCollection[]>([]);
  const [mistakes, setMistakes] = useState<MistakeNotebookEntry[]>([]);
  const [doubts, setDoubts] = useState<StudentDoubt[]>([]);
  const [practiceSessions, setPracticeSessions] = useState<PracticeSessionRecord[]>([]);
  const [allAttempts, setAllAttempts] = useState<MdcatExamAttempt[]>([]);

  useEffect(() => {
    setActiveTab(initialModule);
  }, [initialModule]);

  useEffect(() => {
    setFlashSubject(initialSubject);
    setFlashChapter(initialChapter);
  }, [initialSubject, initialChapter]);

  useEffect(() => {
    if (!uid) return;
    const unsubs = [
      subscribePublishedFlashcards(setFlashcards),
      subscribeMyFlashcardProgress(uid, setProgressMap),
      subscribeMyFlashcardCollections(uid, setCollections),
      subscribeMyMistakes(uid, setMistakes),
      subscribeMyDoubts(uid, setDoubts),
      subscribeMyPracticeSessions(uid, setPracticeSessions),
      subscribeAllExamAttempts(setAllAttempts),
    ];
    return () => unsubs.forEach((u) => u());
  }, [uid]);

  const myExamAttempts = allAttempts.filter((a) => a.studentUid === uid);
  const unrevisedMistakesCount = mistakes.filter((m) => !m.revised).length;
  const openDoubtsCount = doubts.filter((d) => d.status !== 'resolved').length;
  const nowMs = Date.now();
  const dueFlashcardsCount = flashcards.filter((c) => {
    const p = progressMap[c.id];
    return !p || p.status === 'pending' || p.nextReviewAtMs <= nowMs;
  }).length;

  const tabs: Array<{
    id: LearningModuleTab;
    label: string;
    badge?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'flashcards', label: 'Smart Flashcards', badge: dueFlashcardsCount || undefined, icon: Layers },
    { id: 'mistakes', label: 'Mistake Notebook', badge: unrevisedMistakesCount || undefined, icon: NotebookPen },
    { id: 'simulator', label: 'Exam Simulator', icon: ClipboardCheck },
    { id: 'doubts', label: 'Doubt-Solving Centre', badge: openDoubtsCount || undefined, icon: HelpCircle },
    { id: 'weakness', label: 'AI Weakness Detector', icon: Brain },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      {/* Learning Centre Header */}
      <div className="rounded-2xl border border-emerald-950/15 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Home
            </button>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-800">
              Advanced Learning Intelligence
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              MDCAT Blaze Learning Centre
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Master weak chapters with spaced-repetition flashcards, mistake tracking, realistic exam simulation, teacher doubts, and AI diagnostics.
            </p>
          </div>
        </div>

        {/* 5-Module Switcher */}
        <div className="flex flex-wrap gap-2 pt-1">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'border border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'
                }`}
              >
                <tab.icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`font-mono-tabular rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active ? 'bg-amber-400 text-emerald-950' : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Module Canvas */}
      {activeTab === 'flashcards' && (
        <SmartFlashcardsModule
          cards={flashcards}
          progressMap={progressMap}
          collections={collections}
          initialSubject={flashSubject}
          initialChapter={flashChapter}
        />
      )}

      {activeTab === 'mistakes' && (
        <MistakeNotebookModule mistakes={mistakes} initialSubject={flashSubject} />
      )}

      {activeTab === 'simulator' && (
        <MdcatExamPortal
          onNavigate={onNavigate}
          onRunnerActiveChange={onRunnerActiveChange}
        />
      )}

      {activeTab === 'doubts' && <DoubtSolvingModule doubts={doubts} />}

      {activeTab === 'weakness' && (
        <WeaknessDetectorModule
          examAttempts={myExamAttempts}
          practiceSessions={practiceSessions}
          mistakes={mistakes}
          flashcardProgress={progressMap}
          onLaunchWeakPractice={onLaunchWeakPractice}
          onLaunchWeakFlashcards={(subj, chap) => {
            setFlashSubject(subj);
            setFlashChapter(chap || 'All');
            setActiveTab('flashcards');
          }}
        />
      )}
    </div>
  );
}
