import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { BulkMcqImporterBox } from './BulkMcqImporterBox';
import { compressCommunityImageToDataUrl } from '../lib/coverUtils';
import {
  SAMPLE_FLASHCARD_CSV_TEMPLATE,
  SAMPLE_FLASHCARD_JSON_TEMPLATE,
} from '../lib/mcqImportParser';
import {
  assignDoubtToTeacher,
  deleteStudentDoubt,
  postDoubtReply,
  subscribeAllDoubtsForAdmin,
  subscribeDoubtReplies,
  subscribeOfficialEducators,
  updateDoubtStatus,
} from '../lib/doubtService';
import { subscribeAllExamAttempts } from '../lib/examService';
import {
  deleteFlashcard,
  generateFlashcardsWithAi,
  subscribeAllFlashcardsForAdmin,
  upsertFlashcard,
} from '../lib/flashcardService';
import {
  deletePracticeMcq,
  subscribeAllPracticeMcqsForAdmin,
  upsertPracticeMcq,
} from '../lib/practiceService';
import {
  formatTimestampWithTime,
  MDCAT_CHAPTERS_BY_SUBJECT,
  MDCAT_CORE_SUBJECTS,
} from '../lib/validation';
import type {
  DoubtReply,
  DoubtStatus,
  FlashcardDifficulty,
  FlashcardItem,
  MdcatExamAttempt,
  PracticeMcqItem,
  StudentDoubt,
} from '../types/library';

export type AdminLearningSubTab = 'flashcards' | 'mcqs' | 'doubts' | 'analytics';

interface AdminLearningManagerProps {
  canManageFlashcards: boolean;
  canManagePracticeMcqs: boolean;
  canManageDoubts: boolean;
  canViewAnalytics: boolean;
  initialSubTab?: AdminLearningSubTab;
  onAudit?: (action: string, targetType: string, targetId: string, summary: string) => void;
}

function parseDelimitedRow(line: string, delimiter: ',' | '\t'): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function AdminLearningManager({
  canManageFlashcards,
  canManagePracticeMcqs,
  canManageDoubts,
  canViewAnalytics,
  initialSubTab,
  onAudit,
}: AdminLearningManagerProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const availableTabs = useMemo(() => {
    const tabs: Array<{
      id: AdminLearningSubTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [];
    if (canManageFlashcards) {
      tabs.push({ id: 'flashcards', label: 'Flashcards Studio', icon: Layers });
    }
    if (canManagePracticeMcqs) {
      tabs.push({ id: 'mcqs', label: 'Practice MCQ Bank', icon: ClipboardCheck });
    }
    if (canManageDoubts) {
      tabs.push({ id: 'doubts', label: 'Doubt-Solving Queue', icon: HelpCircle });
    }
    if (canViewAnalytics) {
      tabs.push({ id: 'analytics', label: 'Cohort Weakness Analytics', icon: BarChart3 });
    }
    return tabs;
  }, [canManageFlashcards, canManagePracticeMcqs, canManageDoubts, canViewAnalytics]);

  const [subTab, setSubTab] = useState<AdminLearningSubTab>(
    initialSubTab && availableTabs.some((t) => t.id === initialSubTab)
      ? initialSubTab
      : availableTabs[0]?.id || 'flashcards'
  );

  useEffect(() => {
    if (initialSubTab && availableTabs.some((t) => t.id === initialSubTab)) {
      setSubTab(initialSubTab);
    } else if (availableTabs.length > 0 && !availableTabs.some((t) => t.id === subTab)) {
      setSubTab(availableTabs[0].id);
    }
  }, [initialSubTab, availableTabs, subTab]);

  // Datasets
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [practiceMcqs, setPracticeMcqs] = useState<PracticeMcqItem[]>([]);
  const [doubts, setDoubts] = useState<StudentDoubt[]>([]);
  const [educators, setEducators] = useState<Array<{ uid: string; displayName: string }>>([]);
  const [examAttempts, setExamAttempts] = useState<MdcatExamAttempt[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubs: Array<() => void> = [];
    if (canManageFlashcards || canViewAnalytics) {
      unsubs.push(subscribeAllFlashcardsForAdmin(setFlashcards));
    }
    if (canManagePracticeMcqs || canViewAnalytics) {
      unsubs.push(subscribeAllPracticeMcqsForAdmin(setPracticeMcqs));
    }
    if (canManageDoubts || canViewAnalytics) {
      unsubs.push(subscribeAllDoubtsForAdmin(setDoubts));
    }
    if (canManageDoubts) {
      unsubs.push(subscribeOfficialEducators(setEducators));
    }
    if (canViewAnalytics) {
      unsubs.push(subscribeAllExamAttempts(setExamAttempts));
    }
    return () => unsubs.forEach((u) => u());
  }, [firebaseUser, canManageFlashcards, canManagePracticeMcqs, canManageDoubts, canViewAnalytics]);

  // ---------------- FLASHCARDS STUDIO STATE ----------------
  const [editingCard, setEditingCard] = useState<FlashcardItem | null>(null);
  const [fcSubject, setFcSubject] = useState<string>('Biology');
  const [fcChapter, setFcChapter] = useState<string>('Cell Biology & Biomolecules');
  const [fcDifficulty, setFcDifficulty] = useState<FlashcardDifficulty>('Medium');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcExplanation, setFcExplanation] = useState('');
  const [fcImageUrl, setFcImageUrl] = useState('');
  const [fcCaption, setFcCaption] = useState('');
  const [fcPublished, setFcPublished] = useState(true);
  const [fcSaving, setFcSaving] = useState(false);
  const [fcSearch, setFcSearch] = useState('');
  const [fcFilterSubj, setFcFilterSubj] = useState('All');

  // Flashcard AI & Bulk Tools
  const [fcAiTopic, setFcAiTopic] = useState('');
  const [fcAiCount, setFcAiCount] = useState(6);
  const [fcAiBusy, setFcAiBusy] = useState(false);
  const [fcAiPreview, setFcAiPreview] = useState<
    Array<{
      front: string;
      back: string;
      explanation: string;
      difficulty: FlashcardDifficulty;
      chapter: string;
    }>
  >([]);
  const [fcBulkOpen, setFcBulkOpen] = useState(false);
  const [fcBulkText, setFcBulkText] = useState('');
  const [fcBulkBusy, setFcBulkBusy] = useState(false);

  // ---------------- PRACTICE MCQ BANK STATE ----------------
  const [editingMcq, setEditingMcq] = useState<PracticeMcqItem | null>(null);
  const [mcqSubject, setMcqSubject] = useState<string>('Biology');
  const [mcqChapter, setMcqChapter] = useState<string>('Enzymes');
  const [mcqDifficulty, setMcqDifficulty] = useState<FlashcardDifficulty>('Medium');
  const [mcqQuestion, setMcqQuestion] = useState('');
  const [mcqOptions, setMcqOptions] = useState<string[]>(['', '', '', '']);
  const [mcqCorrectIdx, setMcqCorrectIdx] = useState<number>(0);
  const [mcqExplanation, setMcqExplanation] = useState('');
  const [mcqImageUrl, setMcqImageUrl] = useState('');
  const [mcqPublished, setMcqPublished] = useState(true);
  const [mcqSaving, setMcqSaving] = useState(false);
  const [mcqSearch, setMcqSearch] = useState('');
  const [mcqFilterSubj, setMcqFilterSubj] = useState('All');

  // Practice MCQ AI & Bulk
  const [mcqAiTopic, setMcqAiTopic] = useState('');
  const [mcqAiCount, setMcqAiCount] = useState(6);
  const [mcqAiBusy, setMcqAiBusy] = useState(false);
  const [mcqBulkOpen, setMcqBulkOpen] = useState(false);
  const [mcqBulkBusy, setMcqBulkBusy] = useState(false);

  // ---------------- DOUBT QUEUE STATE ----------------
  const [doubtStatusFilter, setDoubtStatusFilter] = useState<'all' | DoubtStatus>('pending');
  const [doubtSubjFilter, setDoubtSubjFilter] = useState('All');
  const [selectedDoubtId, setSelectedDoubtId] = useState<string>('');
  const [doubtReplies, setDoubtReplies] = useState<DoubtReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replyImageUrl, setReplyImageUrl] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const selectedDoubt = useMemo(
    () => doubts.find((d) => d.id === selectedDoubtId) ?? doubts[0] ?? null,
    [doubts, selectedDoubtId]
  );

  useEffect(() => {
    if (!selectedDoubt?.id) {
      setDoubtReplies([]);
      return;
    }
    return subscribeDoubtReplies(selectedDoubt.id, setDoubtReplies);
  }, [selectedDoubt?.id]);

  if (!firebaseUser || availableTabs.length === 0) {
    return null;
  }

  const actorName = profile?.fullName || firebaseUser.displayName || 'Educator';

  const resetFlashcardForm = () => {
    setEditingCard(null);
    setFcFront('');
    setFcBack('');
    setFcExplanation('');
    setFcImageUrl('');
    setFcCaption('');
    setFcPublished(true);
  };

  const handleSaveFlashcard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fcFront.trim() || !fcBack.trim() || fcSaving) return;
    setFcSaving(true);
    try {
      const cardId = await upsertFlashcard({
        id: editingCard?.id,
        subject: fcSubject,
        chapter: fcChapter.trim() || 'General',
        difficulty: fcDifficulty,
        front: fcFront.trim(),
        back: fcBack.trim(),
        explanation: fcExplanation.trim(),
        imageUrl: fcImageUrl.trim() || undefined,
        diagramCaption: fcCaption.trim() || undefined,
        published: fcPublished,
        createdBy: firebaseUser.uid,
        existingCreatedAt: editingCard?.createdAt ?? null,
      });
      onAudit?.(
        editingCard ? 'update_flashcard' : 'create_flashcard',
        'flashcard',
        cardId,
        `${editingCard ? 'Updated' : 'Created'} flashcard in ${fcSubject} (${fcChapter})`
      );
      showToast(editingCard ? 'Flashcard updated' : 'Flashcard created', 'success');
      resetFlashcardForm();
    } catch (err) {
      showToast(
        'Save failed',
        'error',
        err instanceof Error ? err.message : 'Unable to save flashcard.'
      );
    } finally {
      setFcSaving(false);
    }
  };

  const handleGenerateAiFlashcards = async () => {
    if (!fcAiTopic.trim() || fcAiBusy) {
      showToast('Enter topic or notes', 'error', 'Provide a topic or study notes for AI generation.');
      return;
    }
    setFcAiBusy(true);
    try {
      const generated = await generateFlashcardsWithAi({
        subject: fcSubject,
        chapter: fcChapter,
        topicOrNotes: fcAiTopic.trim(),
        difficulty: fcDifficulty,
        count: fcAiCount,
      });
      setFcAiPreview(generated);
      showToast(`Generated ${generated.length} flashcards`, 'success', 'Review and save below.');
    } catch (err) {
      showToast(
        'AI generation failed',
        'error',
        err instanceof Error ? err.message : 'Could not generate flashcards.'
      );
    } finally {
      setFcAiBusy(false);
    }
  };

  const handleCommitAiFlashcards = async () => {
    if (fcAiPreview.length === 0 || fcBulkBusy) return;
    setFcBulkBusy(true);
    let savedCount = 0;
    try {
      for (const item of fcAiPreview) {
        await upsertFlashcard({
          subject: fcSubject,
          chapter: item.chapter || fcChapter || 'General',
          difficulty: item.difficulty || fcDifficulty,
          front: item.front,
          back: item.back,
          explanation: item.explanation || '',
          published: true,
          createdBy: firebaseUser.uid,
        });
        savedCount += 1;
      }
      onAudit?.(
        'bulk_ai_flashcards',
        'flashcard',
        fcSubject,
        `Published ${savedCount} AI-generated flashcards in ${fcSubject}`
      );
      setFcAiPreview([]);
      setFcAiTopic('');
      showToast(`Saved ${savedCount} flashcards to library`, 'success');
    } catch (err) {
      showToast(
        'Batch save stopped',
        'error',
        err instanceof Error ? err.message : `Saved ${savedCount} before interruption.`
      );
    } finally {
      setFcBulkBusy(false);
    }
  };

  const handleBulkImportFlashcards = async () => {
    const raw = fcBulkText.trim();
    if (!raw || fcBulkBusy) return;
    setFcBulkBusy(true);
    try {
      const records: Array<{
        subject: string;
        chapter: string;
        difficulty: FlashcardDifficulty;
        front: string;
        back: string;
        explanation: string;
      }> = [];

      if (raw.startsWith('[')) {
        const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
        if (!Array.isArray(parsed)) throw new Error('JSON must be an array of flashcards.');
        for (const r of parsed) {
          const front = String(r.front || r.question || '').trim();
          const back = String(r.back || r.answer || '').trim();
          if (!front || !back) continue;
          const diffRaw = String(r.difficulty || fcDifficulty);
          const difficulty: FlashcardDifficulty =
            diffRaw === 'Easy' || diffRaw === 'Difficult' ? diffRaw : 'Medium';
          records.push({
            subject: String(r.subject || fcSubject).trim(),
            chapter: String(r.chapter || fcChapter).trim(),
            difficulty,
            front,
            back,
            explanation: String(r.explanation || '').trim(),
          });
        }
      } else {
        const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
        for (const line of lines) {
          const delim = line.includes('\t') ? '\t' : ',';
          const cols = parseDelimitedRow(line, delim);
          if (cols.length < 2) continue;
          if (cols[0].toLowerCase() === 'subject' && cols[3]?.toLowerCase() === 'front') continue;
          if (cols.length >= 5) {
            const diffRaw = cols[2];
            const difficulty: FlashcardDifficulty =
              diffRaw === 'Easy' || diffRaw === 'Difficult' ? diffRaw : 'Medium';
            records.push({
              subject: cols[0] || fcSubject,
              chapter: cols[1] || fcChapter,
              difficulty,
              front: cols[3],
              back: cols[4],
              explanation: cols[5] || '',
            });
          } else {
            records.push({
              subject: fcSubject,
              chapter: fcChapter,
              difficulty: fcDifficulty,
              front: cols[0],
              back: cols[1],
              explanation: cols[2] || '',
            });
          }
        }
      }

      if (records.length === 0) {
        throw new Error('No valid flashcards detected. Use JSON array or CSV lines.');
      }

      for (const rec of records.slice(0, 60)) {
        await upsertFlashcard({
          ...rec,
          published: true,
          createdBy: firebaseUser.uid,
        });
      }
      onAudit?.(
        'bulk_import_flashcards',
        'flashcard',
        fcSubject,
        `Bulk imported ${Math.min(60, records.length)} flashcards`
      );
      setFcBulkText('');
      setFcBulkOpen(false);
      showToast(`Imported ${Math.min(60, records.length)} flashcards`, 'success');
    } catch (err) {
      showToast(
        'Bulk import error',
        'error',
        err instanceof Error ? err.message : 'Check JSON/CSV formatting.'
      );
    } finally {
      setFcBulkBusy(false);
    }
  };

  const resetMcqForm = () => {
    setEditingMcq(null);
    setMcqQuestion('');
    setMcqOptions(['', '', '', '']);
    setMcqCorrectIdx(0);
    setMcqExplanation('');
    setMcqImageUrl('');
    setMcqPublished(true);
  };

  const handleSaveMcq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcqQuestion.trim() || mcqOptions.some((o) => !o.trim()) || mcqSaving) {
      showToast('Complete MCQ fields', 'error', 'Enter question and all 4 options.');
      return;
    }
    setMcqSaving(true);
    try {
      const id = await upsertPracticeMcq({
        id: editingMcq?.id,
        subject: mcqSubject,
        chapter: mcqChapter.trim() || 'General',
        difficulty: mcqDifficulty,
        question: mcqQuestion.trim(),
        options: mcqOptions.map((o) => o.trim()),
        correctIndex: mcqCorrectIdx,
        explanation: mcqExplanation.trim(),
        imageUrl: mcqImageUrl.trim() || undefined,
        published: mcqPublished,
        createdBy: firebaseUser.uid,
        existingCreatedAt: editingMcq?.createdAt ?? null,
      });
      onAudit?.(
        editingMcq ? 'update_practice_mcq' : 'create_practice_mcq',
        'practice_mcq',
        id,
        `${editingMcq ? 'Updated' : 'Created'} Practice MCQ in ${mcqSubject} (${mcqChapter})`
      );
      showToast(editingMcq ? 'Practice MCQ updated' : 'Practice MCQ created', 'success');
      resetMcqForm();
    } catch (err) {
      showToast(
        'Save failed',
        'error',
        err instanceof Error ? err.message : 'Could not save MCQ.'
      );
    } finally {
      setMcqSaving(false);
    }
  };

  const handleGenerateAiPracticeMcqs = async () => {
    if (!mcqAiTopic.trim() || mcqAiBusy) {
      showToast('Enter topic or notes', 'error', 'Describe the topic to generate practice MCQs.');
      return;
    }
    setMcqAiBusy(true);
    try {
      const count = Math.max(5, Math.min(20, mcqAiCount));
      const res = await fetch('/api/exams/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${mcqSubject} - ${mcqChapter} Drill`,
          questionCount: count,
          batchCount: count,
          startNumber: 1,
          timerMinutes: count,
          aiInstructions: `Generate ${count} ${mcqDifficulty} MDCAT MCQs specifically on Subject: ${mcqSubject}, Chapter: ${mcqChapter}. Focus notes: ${mcqAiTopic.trim()}`,
          paperText: mcqAiTopic.trim(),
        }),
      });
      const data = (await res.json()) as {
        questions?: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          subject: string;
          explanation: string;
        }>;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.questions)) {
        throw new Error(data.error || 'AI MCQ generation failed.');
      }

      let saved = 0;
      for (const q of data.questions) {
        await upsertPracticeMcq({
          subject: mcqSubject,
          chapter: mcqChapter.trim() || 'General',
          difficulty: mcqDifficulty,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          published: true,
          createdBy: firebaseUser.uid,
        });
        saved += 1;
      }
      onAudit?.(
        'ai_generate_practice_mcqs',
        'practice_mcq',
        mcqSubject,
        `Generated and published ${saved} Practice MCQs for ${mcqSubject} · ${mcqChapter}`
      );
      setMcqAiTopic('');
      showToast(`Published ${saved} AI Practice MCQs`, 'success');
    } catch (err) {
      showToast(
        'AI generation error',
        'error',
        err instanceof Error ? err.message : 'Unable to generate practice MCQs.'
      );
    } finally {
      setMcqAiBusy(false);
    }
  };

  const handleBulkImportMcqItems = async (
    items: Array<{
      question: string;
      options: [string, string, string, string];
      correctIndex: number;
      subject: string;
      chapter: string;
      difficulty: FlashcardDifficulty;
      explanation: string;
    }>
  ) => {
    if (items.length === 0 || mcqBulkBusy) return;
    setMcqBulkBusy(true);
    try {
      let count = 0;
      for (const item of items.slice(0, 180)) {
        await upsertPracticeMcq({
          subject: item.subject || mcqSubject,
          chapter: item.chapter || mcqChapter,
          difficulty: item.difficulty || mcqDifficulty,
          question: item.question,
          options: item.options,
          correctIndex: item.correctIndex,
          explanation: item.explanation,
          published: true,
          createdBy: firebaseUser.uid,
        });
        count += 1;
      }
      onAudit?.(
        'bulk_import_mcqs',
        'practice_mcq',
        mcqSubject,
        `Bulk imported ${count} Practice MCQs via JSON/CSV`
      );
      setMcqBulkOpen(false);
      showToast(`Imported ${count} Practice MCQs`, 'success');
    } catch (err) {
      showToast(
        'Bulk import failed',
        'error',
        err instanceof Error ? err.message : 'Ensure valid CSV or JSON formatting.'
      );
    } finally {
      setMcqBulkBusy(false);
    }
  };

  const handleReplyDoubt = async (markResolved: boolean) => {
    if (!selectedDoubt || !replyText.trim() || replyBusy) return;
    setReplyBusy(true);
    try {
      await postDoubtReply({
        doubt: selectedDoubt,
        authorUid: firebaseUser.uid,
        authorName: actorName,
        authorRole: 'teacher',
        body: replyText.trim(),
        imageUrl: replyImageUrl.trim() || undefined,
        nextStatus: markResolved ? 'resolved' : 'answered',
      });
      onAudit?.(
        'answer_student_doubt',
        'student_doubt',
        selectedDoubt.id,
        `Replied to ${selectedDoubt.studentName}'s doubt (${selectedDoubt.subject})`
      );
      setReplyText('');
      setReplyImageUrl('');
      showToast(
        markResolved ? 'Reply sent & doubt marked resolved' : 'Answer sent to student',
        'success'
      );
    } catch (err) {
      showToast(
        'Could not send reply',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setReplyBusy(false);
    }
  };

  const handleCompressImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onDone: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const url = await compressCommunityImageToDataUrl(file, 960, 220000);
      onDone(url);
    } catch {
      showToast('Image error', 'error', 'Please select a valid image under 10 MB.');
    }
  };

  const filteredFlashcards = flashcards.filter((c) => {
    if (fcFilterSubj !== 'All' && c.subject !== fcFilterSubj) return false;
    if (fcSearch.trim()) {
      const q = fcSearch.toLowerCase();
      return (
        c.front.toLowerCase().includes(q) ||
        c.back.toLowerCase().includes(q) ||
        c.chapter.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredMcqs = practiceMcqs.filter((m) => {
    if (mcqFilterSubj !== 'All' && m.subject !== mcqFilterSubj) return false;
    if (mcqSearch.trim()) {
      const q = mcqSearch.toLowerCase();
      return m.question.toLowerCase().includes(q) || m.chapter.toLowerCase().includes(q);
    }
    return true;
  });

  const filteredDoubts = doubts.filter((d) => {
    if (doubtStatusFilter !== 'all' && d.status !== doubtStatusFilter) return false;
    if (doubtSubjFilter !== 'All' && d.subject !== doubtSubjFilter) return false;
    return true;
  });

  const pendingDoubtsCount = doubts.filter((d) => d.status === 'pending').length;

  // Cohort analytics calculation from real exam attempts
  const cohortSubjectStats = useMemo(() => {
    const map = new Map<string, { attempted: number; correct: number }>();
    for (const att of examAttempts) {
      if (att.mode !== 'mcq') continue;
      for (const s of att.subjectBreakdown || []) {
        const cur = map.get(s.subject) || { attempted: 0, correct: 0 };
        cur.attempted += Math.max(s.total || 0, s.correct + s.wrong);
        cur.correct += s.correct || 0;
        map.set(s.subject, cur);
      }
    }
    return Array.from(map.entries())
      .map(([subject, data]) => ({
        subject,
        attempted: data.attempted,
        correct: data.correct,
        accuracy: data.attempted > 0 ? Math.round((data.correct / data.attempted) * 100) : 0,
      }))
      .sort((a, b) => a.accuracy - b.accuracy);
  }, [examAttempts]);

  const fcChapterChoices = MDCAT_CHAPTERS_BY_SUBJECT[fcSubject] || [];
  const mcqChapterChoices = MDCAT_CHAPTERS_BY_SUBJECT[mcqSubject] || [];

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {availableTabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-emerald-900 text-white'
                    : 'bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:text-emerald-950'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
                {t.id === 'doubts' && pendingDoubtsCount > 0 && (
                  <span className="font-mono-tabular px-1.5 py-0.5 rounded-md bg-amber-400 text-emerald-950 text-[11px] font-bold">
                    {pendingDoubtsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. FLASHCARDS STUDIO */}
      {subTab === 'flashcards' && canManageFlashcards && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleSaveFlashcard}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingCard ? 'Edit Flashcard' : 'Create Smart Flashcard'}
                </h3>
                {editingCard && (
                  <button
                    type="button"
                    onClick={resetFlashcardForm}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                  <select
                    value={fcSubject}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFcSubject(next);
                      const firstCh = MDCAT_CHAPTERS_BY_SUBJECT[next]?.[0];
                      if (firstCh) setFcChapter(firstCh);
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                  >
                    {MDCAT_CORE_SUBJECTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={fcDifficulty}
                    onChange={(e) => setFcDifficulty(e.target.value as FlashcardDifficulty)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Difficult">Difficult</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Chapter</label>
                <input
                  type="text"
                  list="fc-chapter-list"
                  required
                  value={fcChapter}
                  onChange={(e) => setFcChapter(e.target.value)}
                  placeholder="Chapter name..."
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <datalist id="fc-chapter-list">
                  {fcChapterChoices.map((ch) => (
                    <option key={ch} value={ch} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Front (Question / Concept Prompt) *
                </label>
                <textarea
                  required
                  rows={2}
                  value={fcFront}
                  onChange={(e) => setFcFront(e.target.value)}
                  placeholder="e.g., What is the structural difference between competitive and non-competitive enzyme inhibition?"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Back (Concise Answer) *
                </label>
                <textarea
                  required
                  rows={2}
                  value={fcBack}
                  onChange={(e) => setFcBack(e.target.value)}
                  placeholder="High-yield direct answer..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Detailed Explanation / Memory Aid
                </label>
                <textarea
                  rows={2}
                  value={fcExplanation}
                  onChange={(e) => setFcExplanation(e.target.value)}
                  placeholder="Optional exam trap notes or formula..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Diagram / Visual (optional)
                  </label>
                  <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:underline">
                    <ImageIcon className="w-3.5 h-3.5" />
                    Upload Diagram
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleCompressImage(e, setFcImageUrl)}
                    />
                  </label>
                </div>
                {fcImageUrl && (
                  <div className="relative rounded-xl border border-slate-200 p-2 bg-slate-50">
                    <img
                      src={fcImageUrl}
                      alt="Flashcard diagram preview"
                      className="max-h-32 rounded-lg object-contain mx-auto"
                    />
                    <button
                      type="button"
                      onClick={() => setFcImageUrl('')}
                      aria-label="Remove diagram"
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={fcPublished}
                  onChange={(e) => setFcPublished(e.target.checked)}
                />
                Publish immediately to Student Learning Centre
              </label>

              <button
                type="submit"
                disabled={fcSaving}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {fcSaving ? 'Saving...' : editingCard ? 'Save Changes' : 'Add Flashcard'}
              </button>
            </form>

            {/* AI Flashcard Generator + Bulk Upload */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  AI Flashcard Generator
                </h4>
                <button
                  type="button"
                  onClick={() => setFcBulkOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:underline"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {fcBulkOpen ? 'Hide Bulk Import' : 'Bulk CSV / JSON'}
                </button>
              </div>

              {fcBulkOpen && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-600">
                      Paste JSON/CSV (`subject,chapter,difficulty,front,back,explanation`) or upload a file.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFcBulkText(SAMPLE_FLASHCARD_CSV_TEMPLATE)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Sample CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => setFcBulkText(SAMPLE_FLASHCARD_JSON_TEMPLATE)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Sample JSON
                      </button>
                      <label className="cursor-pointer rounded-md border border-emerald-700 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-emerald-50">
                        Upload File
                        <input
                          type="file"
                          accept=".csv,.tsv,.json,.txt,text/csv,application/json,text/plain"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            void file.text().then(setFcBulkText).catch(() => {
                              showToast('File error', 'error', 'Could not read selected file.');
                            });
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={fcBulkText}
                    onChange={(e) => setFcBulkText(e.target.value)}
                    placeholder='[{"front":"ATP yield per NADH?","back":"2.5–3 ATP","explanation":"Oxidative phosphorylation"}]'
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={fcBulkBusy}
                    onClick={() => void handleBulkImportFlashcards()}
                    className="min-h-[36px] rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white"
                  >
                    {fcBulkBusy ? 'Importing...' : 'Import Batch'}
                  </button>
                </div>
              )}

              <textarea
                rows={2}
                value={fcAiTopic}
                onChange={(e) => setFcAiTopic(e.target.value)}
                placeholder={`Topic or textbook notes for ${fcSubject} · ${fcChapter}...`}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <div className="flex items-center gap-2">
                <select
                  value={fcAiCount}
                  onChange={(e) => setFcAiCount(Number(e.target.value))}
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  {[4, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} cards
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={fcAiBusy}
                  onClick={() => void handleGenerateAiFlashcards()}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {fcAiBusy ? 'Generating...' : 'Generate Flashcards'}
                </button>
              </div>

              {fcAiPreview.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2 max-h-60 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900">
                      Preview ({fcAiPreview.length} cards)
                    </span>
                    <button
                      type="button"
                      disabled={fcBulkBusy}
                      onClick={() => void handleCommitAiFlashcards()}
                      className="min-h-[32px] rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white"
                    >
                      {fcBulkBusy ? 'Saving...' : 'Save & Publish All'}
                    </button>
                  </div>
                  {fcAiPreview.map((c, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 p-2 text-xs">
                      <p className="font-bold text-slate-900">{c.front}</p>
                      <p className="text-emerald-800 mt-0.5">{c.back}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                Existing Flashcards ({filteredFlashcards.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  value={fcSearch}
                  onChange={(e) => setFcSearch(e.target.value)}
                  placeholder="Search cards..."
                  className="min-h-[36px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <select
                  value={fcFilterSubj}
                  onChange={(e) => setFcFilterSubj(e.target.value)}
                  className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="All">All Subjects</option>
                  {MDCAT_CORE_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredFlashcards.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No flashcards match the current filter. Create or generate cards on the left.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
                {filteredFlashcards.map((card) => (
                  <div
                    key={card.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 text-xs">
                      <p className="text-slate-500 font-semibold">
                        {card.subject} · {card.chapter} · {card.difficulty} ·{' '}
                        {card.published ? 'Published' : 'Draft'}
                      </p>
                      <p className="font-bold text-slate-900">{card.front}</p>
                      <p className="text-emerald-800">{card.back}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCard(card);
                          setFcSubject(card.subject);
                          setFcChapter(card.chapter);
                          setFcDifficulty(card.difficulty);
                          setFcFront(card.front);
                          setFcBack(card.back);
                          setFcExplanation(card.explanation || '');
                          setFcImageUrl(card.imageUrl || '');
                          setFcCaption(card.diagramCaption || '');
                          setFcPublished(card.published);
                        }}
                        className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteFlashcard(card.id);
                          onAudit?.('delete_flashcard', 'flashcard', card.id, `Deleted flashcard in ${card.subject}`);
                          showToast('Flashcard deleted', 'info');
                        }}
                        className="min-h-[32px] rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. PRACTICE MCQ BANK */}
      {subTab === 'mcqs' && canManagePracticeMcqs && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleSaveMcq}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingMcq ? 'Edit Practice MCQ' : 'Add Practice Drill MCQ'}
                </h3>
                {editingMcq && (
                  <button
                    type="button"
                    onClick={resetMcqForm}
                    className="text-xs font-semibold text-slate-500"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={mcqSubject}
                  onChange={(e) => {
                    const next = e.target.value;
                    setMcqSubject(next);
                    const firstCh = MDCAT_CHAPTERS_BY_SUBJECT[next]?.[0];
                    if (firstCh) setMcqChapter(firstCh);
                  }}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  {MDCAT_CORE_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={mcqDifficulty}
                  onChange={(e) => setMcqDifficulty(e.target.value as FlashcardDifficulty)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Difficult">Difficult</option>
                </select>
              </div>

              <input
                type="text"
                list="mcq-chapter-list"
                required
                value={mcqChapter}
                onChange={(e) => setMcqChapter(e.target.value)}
                placeholder="Chapter name..."
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
              <datalist id="mcq-chapter-list">
                {mcqChapterChoices.map((ch) => (
                  <option key={ch} value={ch} />
                ))}
              </datalist>

              <textarea
                required
                rows={2}
                value={mcqQuestion}
                onChange={(e) => setMcqQuestion(e.target.value)}
                placeholder="Enter MCQ statement *"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />

              <div className="space-y-2">
                {mcqOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="mcq-correct-opt"
                      checked={mcqCorrectIdx === idx}
                      onChange={() => setMcqCorrectIdx(idx)}
                      aria-label={`Mark option ${String.fromCharCode(65 + idx)} correct`}
                    />
                    <input
                      type="text"
                      required
                      value={opt}
                      onChange={(e) =>
                        setMcqOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`Option ${String.fromCharCode(65 + idx)} *`}
                      className="flex-1 min-h-[36px] rounded-xl border border-slate-300 px-3 text-xs"
                    />
                  </div>
                ))}
              </div>

              <textarea
                rows={2}
                value={mcqExplanation}
                onChange={(e) => setMcqExplanation(e.target.value)}
                placeholder="Explanation (shown in Mistake Notebook & results)..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={mcqPublished}
                    onChange={(e) => setMcqPublished(e.target.checked)}
                  />
                  Publish to Drills
                </label>
                <label className="cursor-pointer inline-flex items-center gap-1 font-bold text-emerald-800 hover:underline">
                  <ImageIcon className="w-3.5 h-3.5" />
                  Attach Image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleCompressImage(e, setMcqImageUrl)}
                  />
                </label>
              </div>

              {mcqImageUrl && (
                <div className="relative rounded-xl border border-slate-200 p-2 bg-slate-50">
                  <img src={mcqImageUrl} alt="MCQ figure" className="max-h-28 rounded mx-auto" />
                  <button
                    type="button"
                    onClick={() => setMcqImageUrl('')}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={mcqSaving}
                className="w-full min-h-[42px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
              >
                {mcqSaving ? 'Saving...' : editingMcq ? 'Update Practice MCQ' : 'Add Practice MCQ'}
              </button>
            </form>

            {/* AI Generator + JSON / CSV Bulk Import */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  AI Practice MCQ Generator
                </h4>
                <button
                  type="button"
                  onClick={() => setMcqBulkOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:underline"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {mcqBulkOpen ? 'Hide CSV / JSON' : 'Bulk CSV / JSON'}
                </button>
              </div>
              {mcqBulkOpen && (
                <BulkMcqImporterBox
                  defaultSubject={mcqSubject}
                  defaultChapter={mcqChapter}
                  defaultDifficulty={mcqDifficulty}
                  maxItems={180}
                  busy={mcqBulkBusy}
                  title="Practice Drill CSV / JSON Importer"
                  subtitle="Paste CSV, TSV, or JSON text or upload a file to publish practice MCQs instantly."
                  onImport={async (items) => {
                    await handleBulkImportMcqItems(items);
                  }}
                />
              )}
              <textarea
                rows={2}
                value={mcqAiTopic}
                onChange={(e) => setMcqAiTopic(e.target.value)}
                placeholder={`Topic or notes for ${mcqSubject} · ${mcqChapter}...`}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <div className="flex items-center gap-2">
                <select
                  value={mcqAiCount}
                  onChange={(e) => setMcqAiCount(Number(e.target.value))}
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
                >
                  {[5, 8, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} MCQs
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={mcqAiBusy}
                  onClick={() => void handleGenerateAiPracticeMcqs()}
                  className="flex-1 min-h-[38px] rounded-xl bg-amber-400 px-3 text-xs font-bold text-emerald-950 hover:bg-amber-300"
                >
                  {mcqAiBusy ? 'Generating & Saving...' : 'Generate & Publish MCQs'}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                Practice Question Bank ({filteredMcqs.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  value={mcqSearch}
                  onChange={(e) => setMcqSearch(e.target.value)}
                  placeholder="Search MCQs..."
                  className="min-h-[36px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <select
                  value={mcqFilterSubj}
                  onChange={(e) => setMcqFilterSubj(e.target.value)}
                  className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="All">All Subjects</option>
                  {MDCAT_CORE_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredMcqs.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No Practice MCQs added yet. Use the form or AI generator on the left.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
                {filteredMcqs.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 text-xs">
                      <p className="text-slate-500 font-semibold">
                        {m.subject} · {m.chapter} · {m.difficulty} ·{' '}
                        {m.published ? 'Published' : 'Draft'}
                      </p>
                      <p className="font-bold text-slate-900">{m.question}</p>
                      <p className="text-emerald-800">
                        Key: {String.fromCharCode(65 + m.correctIndex)} — {m.options[m.correctIndex]}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMcq(m);
                          setMcqSubject(m.subject);
                          setMcqChapter(m.chapter);
                          setMcqDifficulty(m.difficulty);
                          setMcqQuestion(m.question);
                          setMcqOptions(m.options);
                          setMcqCorrectIdx(m.correctIndex);
                          setMcqExplanation(m.explanation);
                          setMcqImageUrl(m.imageUrl || '');
                          setMcqPublished(m.published);
                        }}
                        className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePracticeMcq(m.id);
                          onAudit?.('delete_practice_mcq', 'practice_mcq', m.id, `Deleted MCQ in ${m.subject}`);
                          showToast('MCQ deleted', 'info');
                        }}
                        className="min-h-[32px] rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. DOUBT-SOLVING QUEUE */}
      {subTab === 'doubts' && canManageDoubts && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                Student Doubts ({filteredDoubts.length})
              </h3>
              <div className="flex gap-1.5">
                <select
                  value={doubtStatusFilter}
                  onChange={(e) => setDoubtStatusFilter(e.target.value as 'all' | DoubtStatus)}
                  className="min-h-[34px] rounded-xl border border-slate-300 bg-white px-2 text-xs font-semibold"
                >
                  <option value="pending">Pending</option>
                  <option value="answered">Answered</option>
                  <option value="resolved">Resolved</option>
                  <option value="all">All Statuses</option>
                </select>
                <select
                  value={doubtSubjFilter}
                  onChange={(e) => setDoubtSubjFilter(e.target.value)}
                  className="min-h-[34px] rounded-xl border border-slate-300 bg-white px-2 text-xs font-semibold"
                >
                  <option value="All">All Subjects</option>
                  {MDCAT_CORE_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredDoubts.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No doubts in this view.
              </p>
            ) : (
              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {filteredDoubts.map((d) => {
                  const active = selectedDoubt?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDoubtId(d.id)}
                      className={`w-full text-left rounded-xl border p-3 transition-colors space-y-1 ${
                        active
                          ? 'border-emerald-700 bg-emerald-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span className="text-emerald-900 truncate">
                          {d.subject} · {d.chapter}
                        </span>
                        <span
                          className={
                            d.status === 'resolved'
                              ? 'text-slate-600'
                              : d.status === 'answered'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                          }
                        >
                          {d.status.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 line-clamp-1">{d.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {d.studentName} · {d.replyCount} replies
                        {d.assignedToName ? ` · Assigned: ${d.assignedToName}` : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            {!selectedDoubt ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Select a student doubt on the left to inspect and answer it.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-xs font-semibold text-emerald-800">
                      {selectedDoubt.subject} · {selectedDoubt.chapter} · Asked by {selectedDoubt.studentName}
                    </p>
                    <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                      {selectedDoubt.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedDoubt.assignedToUid}
                      onChange={async (e) => {
                        const targetUid = e.target.value;
                        const teacher = educators.find((ed) => ed.uid === targetUid);
                        await assignDoubtToTeacher(
                          selectedDoubt.id,
                          targetUid,
                          teacher?.displayName || ''
                        );
                        onAudit?.(
                          'assign_doubt',
                          'student_doubt',
                          selectedDoubt.id,
                          `Assigned doubt to ${teacher?.displayName || 'Unassigned'}`
                        );
                        showToast('Educator assignment updated', 'success');
                      }}
                      className="min-h-[34px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="">Unassigned</option>
                      {educators.map((ed) => (
                        <option key={ed.uid} value={ed.uid}>
                          <UserCheck className="w-3 h-3 inline" /> {ed.displayName}
                        </option>
                      ))}
                    </select>

                    <select
                      value={selectedDoubt.status}
                      onChange={async (e) => {
                        const nextStatus = e.target.value as DoubtStatus;
                        await updateDoubtStatus(selectedDoubt.id, nextStatus);
                        showToast(`Status changed to ${nextStatus}`, 'info');
                      }}
                      className="min-h-[34px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="pending">Pending</option>
                      <option value="answered">Answered</option>
                      <option value="resolved">Resolved</option>
                    </select>

                    <button
                      type="button"
                      onClick={async () => {
                        await deleteStudentDoubt(selectedDoubt.id);
                        setSelectedDoubtId('');
                        showToast('Doubt deleted', 'info');
                      }}
                      className="min-h-[34px] rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-xs font-bold text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {selectedDoubt.description}
                  </p>
                  {selectedDoubt.imageUrl && (
                    <img
                      src={selectedDoubt.imageUrl}
                      alt="Student uploaded question"
                      className="max-h-60 rounded-xl border border-slate-200 object-contain"
                    />
                  )}
                </div>

                {/* Conversation Replies */}
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {doubtReplies.map((rep) => (
                    <div
                      key={rep.id}
                      className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                        rep.authorRole === 'teacher'
                          ? 'border-emerald-200 bg-emerald-50/60'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className={rep.authorRole === 'teacher' ? 'text-emerald-900' : 'text-slate-700'}>
                          {rep.authorName} · {rep.authorRole === 'teacher' ? 'Educator' : 'Student'}
                        </span>
                        <span className="font-mono-tabular text-slate-400">
                          {formatTimestampWithTime(rep.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-800 whitespace-pre-wrap">{rep.body}</p>
                      {rep.imageUrl && (
                        <img
                          src={rep.imageUrl}
                          alt="Reply diagram"
                          className="max-h-40 rounded-lg border border-slate-200"
                        />
                      )}
                    </div>
                  ))}
                </div>

                {/* Teacher Reply Composer */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write step-by-step explanation for this student..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                  {replyImageUrl && (
                    <div className="relative inline-block">
                      <img src={replyImageUrl} alt="Answer diagram" className="max-h-28 rounded-lg border" />
                      <button
                        type="button"
                        onClick={() => setReplyImageUrl('')}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:underline">
                      <ImageIcon className="w-4 h-4" />
                      Attach Diagram
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleCompressImage(e, setReplyImageUrl)}
                      />
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={replyBusy || !replyText.trim()}
                        onClick={() => void handleReplyDoubt(false)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send Answer
                      </button>
                      <button
                        type="button"
                        disabled={replyBusy || !replyText.trim()}
                        onClick={() => void handleReplyDoubt(true)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-3.5 text-xs font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Send &amp; Resolve
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 4. COHORT WEAKNESS & MODULE ANALYTICS */}
      {subTab === 'analytics' && canViewAnalytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Published Flashcards</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                {flashcards.filter((c) => c.published).length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Published Practice MCQs</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                {practiceMcqs.filter((m) => m.published).length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Pending Student Doubts</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-amber-700">
                {pendingDoubtsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Recorded Mock Attempts</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-900">
                {examAttempts.length}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Cohort Subject Accuracy (Sorted Weakest First)
              </h3>
              <p className="text-xs text-slate-500">
                Aggregated strictly from verified MCQ mock exam attempts across all students.
              </p>
            </div>

            {cohortSubjectStats.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                No completed MCQ mock exam attempts recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {cohortSubjectStats.map((s) => (
                  <div key={s.subject} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-900">{s.subject}</span>
                      <span className="font-mono-tabular text-slate-700">
                        {s.accuracy}% ({s.correct}/{s.attempted} MCQs)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          s.accuracy < 60
                            ? 'bg-rose-600'
                            : s.accuracy < 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.max(3, s.accuracy)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
