import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Code2,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  HardDrive,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  computeExamRankings,
  deleteMdcatExam,
  fetchHtmlFromUrlApi,
  generateExamViaAiBatches,
  saveMdcatExam,
  subscribeAllExamAttempts,
  subscribeExams,
  toggleMdcatExamPublished,
} from '../lib/examService';
import { BulkMcqImporterBox } from './BulkMcqImporterBox';
import { toMdcatExamQuestions } from '../lib/mcqImportParser';
import { formatTimerClock, formatTimestampWithTime } from '../lib/validation';
import type { MdcatExam, MdcatExamAttempt, MdcatExamMode, MdcatMcqQuestion } from '../types/library';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsText(file);
  });
}

export function AdminExamStudio() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [exams, setExams] = useState<MdcatExam[]>([]);
  const [attempts, setAttempts] = useState<MdcatExamAttempt[]>([]);
  const [studioTab, setStudioTab] = useState<'builder' | 'manage' | 'ranks'>('builder');

  // Builder state
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [mode, setMode] = useState<MdcatExamMode>('mcq');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjects, setSubjects] = useState('Biology, Chemistry, Physics, English, Logical Reasoning');
  const [questionCount, setQuestionCount] = useState<number>(180);
  const [timerMinutes, setTimerMinutes] = useState<number>(180);
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [published, setPublished] = useState(true);

  // Google Drive / PDF / Text inputs for AI MCQ mode
  const [paperUrl, setPaperUrl] = useState('');
  const [keyUrl, setKeyUrl] = useState('');
  const [paperText, setPaperText] = useState('');
  const [keyText, setKeyText] = useState('');
  const [paperFileName, setPaperFileName] = useState('');
  const [paperFileBase64, setPaperFileBase64] = useState('');
  const [paperFileMime, setPaperFileMime] = useState('application/pdf');
  const [keyFileName, setKeyFileName] = useState('');
  const [keyFileBase64, setKeyFileBase64] = useState('');
  const [keyFileMime, setKeyFileMime] = useState('application/pdf');
  const [aiInstructions, setAiInstructions] = useState('');

  // Generated MCQs & editor
  const [questions, setQuestions] = useState<MdcatMcqQuestion[]>([]);
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState<{
    batchIndex: number;
    totalBatches: number;
    generatedCount: number;
    targetCount: number;
  } | null>(null);
  const [questionSearch, setQuestionSearch] = useState('');
  const [editingQIndex, setEditingQIndex] = useState<number | null>(null);

  // HTML exam state
  const [htmlContent, setHtmlContent] = useState('');
  const [htmlDriveUrl, setHtmlDriveUrl] = useState('');
  const [fetchingHtml, setFetchingHtml] = useState(false);
  const [previewHtmlOpen, setPreviewHtmlOpen] = useState(false);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsubExams = subscribeExams(true, setExams);
    const unsubAttempts = subscribeAllExamAttempts(setAttempts);
    return () => {
      unsubExams();
      unsubAttempts();
    };
  }, []);

  const rankings = useMemo(() => computeExamRankings(attempts), [attempts]);

  const attemptsPerExam = useMemo(() => {
    const map = new Map<string, number>();
    attempts.forEach((a) => map.set(a.examId, (map.get(a.examId) || 0) + 1));
    return map;
  }, [attempts]);

  const resetBuilder = () => {
    setEditingExamId(null);
    setMode('mcq');
    setTitle('');
    setDescription('');
    setSubjects('Biology, Chemistry, Physics, English, Logical Reasoning');
    setQuestionCount(180);
    setTimerMinutes(180);
    setNegativeMarking(false);
    setPublished(true);
    setPaperUrl('');
    setKeyUrl('');
    setPaperText('');
    setKeyText('');
    setPaperFileName('');
    setPaperFileBase64('');
    setKeyFileName('');
    setKeyFileBase64('');
    setAiInstructions('');
    setQuestions([]);
    setHtmlContent('');
    setHtmlDriveUrl('');
    setEditingQIndex(null);
  };

  const handleLoadExamForEdit = (exam: MdcatExam) => {
    setEditingExamId(exam.id);
    setMode(exam.mode);
    setTitle(exam.title);
    setDescription(exam.description);
    setSubjects(exam.subjects);
    setQuestionCount(exam.questionCount);
    setTimerMinutes(exam.timerMinutes);
    setNegativeMarking(exam.negativeMarking);
    setPublished(exam.published);
    setPaperUrl(exam.paperSourceUrl || '');
    setKeyUrl(exam.keySourceUrl || '');
    setAiInstructions(exam.aiInstructions || '');
    setQuestions(exam.questions);
    setHtmlContent(exam.htmlContent);
    setStudioTab('builder');
  };

  const handlePaperFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        if (file.size > 10 * 1024 * 1024) {
          showToast('File too large', 'error', 'PDF must be under 10 MB for AI parsing (or use Google Drive link).');
          return;
        }
        const b64 = await readFileAsBase64(file);
        setPaperFileBase64(b64);
        setPaperFileMime('application/pdf');
        setPaperFileName(file.name);
        showToast('Question paper PDF attached', 'success', file.name);
      } else {
        const text = await readFileAsText(file);
        setPaperText(text.slice(0, 200000));
        setPaperFileName(file.name);
        setPaperFileBase64('');
        showToast('Question paper text loaded', 'success', file.name);
      }
    } catch (err) {
      showToast('File read failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      e.target.value = '';
    }
  };

  const handleKeyFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        if (file.size > 10 * 1024 * 1024) {
          showToast('File too large', 'error', 'Answer key PDF must be under 10 MB.');
          return;
        }
        const b64 = await readFileAsBase64(file);
        setKeyFileBase64(b64);
        setKeyFileMime('application/pdf');
        setKeyFileName(file.name);
        showToast('Answer key PDF attached', 'success', file.name);
      } else {
        const text = await readFileAsText(file);
        setKeyText(text.slice(0, 80000));
        setKeyFileName(file.name);
        setKeyFileBase64('');
        showToast('Answer key text loaded', 'success', file.name);
      }
    } catch (err) {
      showToast('File read failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      e.target.value = '';
    }
  };

  const handleHtmlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await readFileAsText(file);
      if (content.length > 645000) {
        showToast('HTML file too large', 'error', 'Maximum size is 640 KB so it loads fast inside the app.');
        return;
      }
      setHtmlContent(content);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(html?|txt)$/i, '').replace(/[_-]+/g, ' '));
      }
      showToast('HTML paper loaded', 'success', `${file.name} (${Math.round(content.length / 1024)} KB)`);
    } catch (err) {
      showToast('Read error', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      e.target.value = '';
    }
  };

  const handleFetchHtmlFromDrive = async () => {
    if (!htmlDriveUrl.trim()) {
      showToast('Enter link first', 'error', 'Paste a Google Drive or direct HTML URL.');
      return;
    }
    setFetchingHtml(true);
    try {
      const html = await fetchHtmlFromUrlApi(htmlDriveUrl.trim());
      setHtmlContent(html);
      showToast('HTML paper imported', 'success', 'Ready for in-app preview & publishing.');
    } catch (err) {
      showToast('Import failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setFetchingHtml(false);
    }
  };

  const handleGenerateWithAi = async () => {
    const safeCount = Math.min(180, Math.max(5, Math.round(Number(questionCount) || 180)));
    setQuestionCount(safeCount);
    setGenerating(true);
    setGenProgress({
      batchIndex: 1,
      totalBatches: Math.ceil(safeCount / 45),
      generatedCount: 0,
      targetCount: safeCount,
    });

    try {
      const result = await generateExamViaAiBatches({
        title: title.trim(),
        questionCount: safeCount,
        timerMinutes,
        aiInstructions,
        paperUrl: paperUrl.trim(),
        keyUrl: keyUrl.trim(),
        paperText: paperText.trim(),
        keyText: keyText.trim(),
        paperFileBase64: paperFileBase64 || undefined,
        paperFileMime,
        keyFileBase64: keyFileBase64 || undefined,
        keyFileMime,
        onProgress: setGenProgress,
      });

      if (result.questions.length === 0) {
        showToast('No MCQs extracted', 'error', 'Check that the Drive link is shared as "Anyone with the link" or try pasting text.');
        return;
      }

      setQuestions(result.questions);
      if (!title.trim() && result.suggestedTitle) {
        setTitle(result.suggestedTitle);
      }
      showToast(
        'Quiz ready for review',
        'success',
        `${result.questions.length} MCQs parsed & matched with explanations.`
      );
    } catch (err) {
      showToast('AI Quiz Builder error', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setGenerating(false);
      setGenProgress(null);
    }
  };

  const handleUpdateQuestion = (index: number, patch: Partial<MdcatMcqQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  };

  const handleAddBlankQuestion = () => {
    if (questions.length >= 180) {
      showToast('Maximum 180 MCQs reached', 'info');
      return;
    }
    const nextNum = questions.length + 1;
    setQuestions((prev) => [
      ...prev,
      {
        number: nextNum,
        question: `Question ${nextNum}`,
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        correctIndex: 0,
        subject: 'Biology',
        explanation: '',
      },
    ]);
    setEditingQIndex(questions.length);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!title.trim()) {
      showToast('Title required', 'error', 'Enter a clear exam or quiz title.');
      return;
    }
    if (mode === 'mcq' && questions.length < 1) {
      showToast('Generate or add MCQs first', 'error', 'Click "Convert & Build Quiz with AI" before saving.');
      return;
    }
    if (mode === 'html' && !htmlContent.trim()) {
      showToast('HTML content required', 'error', 'Upload an HTML file, fetch from Drive, or paste HTML code.');
      return;
    }

    setSaving(true);
    try {
      await saveMdcatExam({
        id: editingExamId || undefined,
        title: title.trim(),
        description: description.trim(),
        mode,
        questionCount: mode === 'mcq' ? questions.length : questionCount,
        timerMinutes,
        subjects: subjects.trim(),
        paperSourceUrl: paperUrl.trim(),
        keySourceUrl: keyUrl.trim(),
        aiInstructions: aiInstructions.trim(),
        negativeMarking,
        questions,
        htmlContent,
        published,
        createdBy: firebaseUser.uid,
      });

      showToast(
        editingExamId ? 'Exam updated' : published ? 'Exam published to Students' : 'Exam saved as draft',
        'success',
        title.trim()
      );
      resetBuilder();
      setStudioTab('manage');
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const filteredQuestions = useMemo(() => {
    const q = questionSearch.trim().toLowerCase();
    if (!q) return questions.map((item, idx) => ({ item, idx }));
    return questions
      .map((item, idx) => ({ item, idx }))
      .filter(
        ({ item }) =>
          item.question.toLowerCase().includes(q) ||
          item.subject.toLowerCase().includes(q) ||
          String(item.number) === q
      );
  }, [questions, questionSearch]);

  return (
    <div className="space-y-6">
      {/* Studio Sub-Navigation */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
            <Sparkles className="w-4 h-4 text-amber-600" aria-hidden="true" />
            <span>ADMIN-ONLY · MDCAT MOCK EXAMS &amp; AI QUIZ STUDIO</span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
            Google Drive AI Paper Converter, HTML Portal &amp; Score Predictor
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Upload 5 to 180 MCQs via Google Drive + Answer Key, embed ready-made HTML tests in-app, and monitor student ranks &amp; 180-mark predictions.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0 overflow-x-auto">
          {(
            [
              { id: 'builder', label: editingExamId ? 'Edit Paper' : 'AI Quiz & HTML Builder' },
              { id: 'manage', label: `Uploaded Papers (${exams.length})` },
              { id: 'ranks', label: `Ranks & /180 Predictions (${rankings.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStudioTab(t.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                studioTab === t.id
                  ? 'bg-white text-emerald-950 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* STUDIO TAB 1: BUILDER */}
      {studioTab === 'builder' && (
        <form onSubmit={handleSaveExam} className="space-y-6">
          {/* Format Mode Selector */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode('mcq')}
                  className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold border transition-colors ${
                    mode === 'mcq'
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  AI Quiz &amp; 180-MCQ Paper Builder
                </button>
                <button
                  type="button"
                  onClick={() => setMode('html')}
                  className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold border transition-colors ${
                    mode === 'html'
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Code2 className="w-4 h-4" aria-hidden="true" />
                  In-App HTML Interactive Paper
                </button>
              </div>

              {editingExamId && (
                <button
                  type="button"
                  onClick={resetBuilder}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel Edit
                </button>
              )}
            </div>

            {/* Common Paper Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Exam / Quiz Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., UHS Full-Length MDCAT Mock Test #1 (180 MCQs)"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Number of Questions (5–180)
                </label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={questionCount}
                  onChange={(e) =>
                    setQuestionCount(Math.min(180, Math.max(5, Number(e.target.value) || 5)))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono-tabular focus:border-emerald-700 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[10, 25, 50, 100, 180].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setQuestionCount(preset);
                        if (preset === 180) setTimerMinutes(180);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold border ${
                        questionCount === preset
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset === 180 ? '180 MDCAT' : preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Exam Timer (Minutes)
                </label>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={timerMinutes}
                  onChange={(e) =>
                    setTimerMinutes(Math.min(300, Math.max(5, Number(e.target.value) || 180)))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono-tabular focus:border-emerald-700 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[15, 30, 60, 120, 180].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setTimerMinutes(mins)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-semibold border ${
                        timerMinutes === mins
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subjects Included
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={subjects}
                  onChange={(e) => setSubjects(e.target.value)}
                  placeholder="Biology, Chemistry, Physics, English, Logical Reasoning"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Student Instructions / Description
                </label>
                <input
                  type="text"
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., PMDC 2026 pattern mock paper. Solve carefully within 180 minutes."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={negativeMarking}
                  onChange={(e) => setNegativeMarking(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                />
                Enable Negative Marking (-0.25 per wrong MCQ)
              </label>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                />
                Publish immediately to Student Portal
              </label>
            </div>
          </div>

          {/* MODE A: AI QUIZ & GOOGLE DRIVE CONVERTER */}
          {mode === 'mcq' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Question Paper Input */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      1. Question Paper (Google Drive / PDF / Text)
                    </h3>
                    <label className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload File
                      <input
                        type="file"
                        accept=".pdf,.txt,.md,.csv"
                        onChange={handlePaperFileUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <input
                    type="url"
                    value={paperUrl}
                    onChange={(e) => setPaperUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... (share as Anyone with link)"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-emerald-700 focus:outline-none"
                  />

                  {paperFileName && (
                    <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs text-emerald-900">
                      <span className="truncate font-medium">Attached: {paperFileName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPaperFileName('');
                          setPaperFileBase64('');
                        }}
                        className="text-emerald-800 hover:text-red-700 font-semibold ml-2"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <textarea
                    rows={4}
                    value={paperText}
                    onChange={(e) => setPaperText(e.target.value)}
                    placeholder="Or paste MCQ paper text directly here..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                {/* Answer Key Input */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-amber-600" aria-hidden="true" />
                      2. Official Answer Key (Separate Drive / PDF / Text)
                    </h3>
                    <label className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-amber-700 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Key
                      <input
                        type="file"
                        accept=".pdf,.txt,.md,.csv"
                        onChange={handleKeyFileUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <input
                    type="url"
                    value={keyUrl}
                    onChange={(e) => setKeyUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... (Answer Key Drive URL)"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-emerald-700 focus:outline-none"
                  />

                  {keyFileName && (
                    <div className="flex items-center justify-between rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
                      <span className="truncate font-medium">Attached Key: {keyFileName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setKeyFileName('');
                          setKeyFileBase64('');
                        }}
                        className="text-amber-900 hover:text-red-700 font-semibold ml-2"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <textarea
                    rows={4}
                    value={keyText}
                    onChange={(e) => setKeyText(e.target.value)}
                    placeholder="Or paste Answer Key directly (e.g. 1. B  2. D  3. A  4. C ...)"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <BulkMcqImporterBox
                allowAppend
                maxItems={180}
                defaultSubject={subjects.split(',')[0]?.trim() || 'Biology'}
                defaultChapter="Full Mock Test"
                title="Direct JSON / CSV Question Importer (Optional Instant Upload)"
                subtitle="Paste JSON or CSV/TSV questions, or upload a .csv / .json / .txt file directly into this mock exam without waiting for AI extraction."
                onImport={(items, importMode) => {
                  if (importMode === 'append' && questions.length > 0) {
                    const nextBatch = toMdcatExamQuestions(items, questions.length + 1);
                    const combined = [...questions, ...nextBatch]
                      .slice(0, 180)
                      .map((q, idx) => ({ ...q, number: idx + 1 }));
                    setQuestions(combined);
                    setQuestionCount(combined.length);
                    showToast(
                      `Appended ${nextBatch.length} MCQs (${combined.length} total)`,
                      'success'
                    );
                  } else {
                    const replaced = toMdcatExamQuestions(items, 1).slice(0, 180);
                    setQuestions(replaced);
                    setQuestionCount(replaced.length);
                    showToast(`Loaded ${replaced.length} MCQs into exam preview`, 'success');
                  }
                }}
              />

              {/* Admin AI Director Instructions */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-800">
                  3. AI Quiz Design &amp; Enlisting Instructions (Direct how AI formats, orders &amp; structures the quiz)
                </label>
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={aiInstructions}
                  onChange={(e) => setAiInstructions(e.target.value)}
                  placeholder="Example: Order questions with Biology (1-68), Chemistry (69-122), Physics (123-158), English (159-171), Logical Reasoning (172-180). Clean up scan typos, keep options concise, and add PMDC high-yield explanations."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {/* Generate Action & Batch Progress */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-600">
                  {genProgress ? (
                    <span className="font-semibold text-emerald-800 font-mono-tabular">
                      AI Processing Batch {genProgress.batchIndex} of {genProgress.totalBatches} ·{' '}
                      {genProgress.generatedCount} / {genProgress.targetCount} MCQs ready...
                    </span>
                  ) : (
                    <span>
                      Target: <strong className="font-mono-tabular">{questionCount} MCQs</strong> ·{' '}
                      <strong className="font-mono-tabular">{timerMinutes} min</strong> timer
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleAddBlankQuestion}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="w-4 h-4" />
                    Add Manual MCQ
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateWithAi}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" aria-hidden="true" />
                    {generating ? 'Converting with AI...' : 'Convert & Build Quiz with AI'}
                  </button>
                </div>
              </div>

              {/* Parsed Questions Preview & Inline Editor */}
              {questions.length > 0 && (
                <div className="border-t border-slate-200 pt-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Parsed Quiz Preview ({questions.length} MCQs)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Inspect or adjust any question, option, answer key index, or explanation before publishing.
                      </p>
                    </div>
                    <input
                      type="search"
                      value={questionSearch}
                      onChange={(e) => setQuestionSearch(e.target.value)}
                      placeholder="Filter by # or keyword..."
                      className="min-h-[38px] w-full sm:w-64 rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div className="max-h-[480px] overflow-y-auto space-y-3 pr-1">
                    {filteredQuestions.map(({ item, idx }) => {
                      const isEditing = editingQIndex === idx;
                      return (
                        <div
                          key={`${item.number}_${idx}`}
                          className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="text-xs text-slate-500 font-semibold flex flex-wrap items-center gap-2">
                              <span className="font-mono-tabular text-emerald-900">
                                Q{item.number}
                              </span>
                              <span>·</span>
                              <span>{item.subject}</span>
                              <span>·</span>
                              <span className="text-emerald-700">
                                Key: Option {String.fromCharCode(65 + item.correctIndex)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingQIndex(isEditing ? null : idx)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                {isEditing ? 'Done' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuestions((prev) =>
                                    prev
                                      .filter((_, i) => i !== idx)
                                      .map((q, n) => ({ ...q, number: n + 1 }))
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-rose-200 bg-white text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                Remove
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-3 pt-1">
                              <textarea
                                rows={2}
                                value={item.question}
                                onChange={(e) =>
                                  handleUpdateQuestion(idx, { question: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {item.options.map((opt, oIdx) => (
                                  <div key={oIdx} className="flex items-center gap-2">
                                    <input
                                      type="radio"
                                      name={`correct_${idx}`}
                                      checked={item.correctIndex === oIdx}
                                      onChange={() =>
                                        handleUpdateQuestion(idx, { correctIndex: oIdx })
                                      }
                                    />
                                    <span className="text-xs font-bold w-4">
                                      {String.fromCharCode(65 + oIdx)}
                                    </span>
                                    <input
                                      type="text"
                                      value={opt}
                                      onChange={(e) => {
                                        const nextOpts = [...item.options];
                                        nextOpts[oIdx] = e.target.value;
                                        handleUpdateQuestion(idx, { options: nextOpts });
                                      }}
                                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                ))}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <select
                                  value={item.subject}
                                  onChange={(e) =>
                                    handleUpdateQuestion(idx, { subject: e.target.value })
                                  }
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                >
                                  {[
                                    'Biology',
                                    'Chemistry',
                                    'Physics',
                                    'English',
                                    'Logical Reasoning',
                                  ].map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={item.explanation}
                                  onChange={(e) =>
                                    handleUpdateQuestion(idx, { explanation: e.target.value })
                                  }
                                  placeholder="Explanation..."
                                  className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="text-sm font-medium text-slate-900">{item.question}</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                                {item.options.map((opt, oIdx) => (
                                  <div
                                    key={oIdx}
                                    className={`rounded-lg px-2.5 py-1.5 border ${
                                      oIdx === item.correctIndex
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                                        : 'bg-white border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    {String.fromCharCode(65 + oIdx)}) {opt}
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODE B: HTML UPLOAD / IN-APP EMBED */}
          {mode === 'html' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Upload Pre-Built HTML Quiz / Interactive Test
                  </h3>
                  <p className="text-xs text-slate-600">
                    Students open HTML papers seamlessly inside the app interface — never redirected to external tabs or Google viewers.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Upload .HTML File
                    <input
                      type="file"
                      accept=".html,.htm,text/html"
                      onChange={handleHtmlFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {htmlContent.trim() && (
                    <button
                      type="button"
                      onClick={() => setPreviewHtmlOpen((p) => !p)}
                      className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Eye className="w-4 h-4" />
                      {previewHtmlOpen ? 'Hide Preview' : 'Preview In-App'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={htmlDriveUrl}
                  onChange={(e) => setHtmlDriveUrl(e.target.value)}
                  placeholder="Optional: Import .html file from Google Drive share link..."
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={fetchingHtml}
                  onClick={handleFetchHtmlFromDrive}
                  className="min-h-[42px] rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                >
                  {fetchingHtml ? 'Fetching...' : 'Fetch HTML from Link'}
                </button>
              </div>

              <textarea
                rows={10}
                value={htmlContent}
                onChange={(e) => setHtmlContent(e.target.value)}
                placeholder="<!DOCTYPE html><html>... Paste full HTML quiz or study app code here ...</html>"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs focus:border-emerald-700 focus:outline-none"
              />

              {previewHtmlOpen && htmlContent.trim() && (
                <div className="rounded-xl border border-emerald-300 overflow-hidden bg-white">
                  <div className="bg-emerald-950 text-white px-4 py-2 text-xs font-semibold flex items-center justify-between">
                    <span>In-App HTML Preview ({Math.round(htmlContent.length / 1024)} KB)</span>
                    <button
                      type="button"
                      onClick={() => setPreviewHtmlOpen(false)}
                      className="text-emerald-200 hover:text-white"
                    >
                      Close Preview
                    </button>
                  </div>
                  <iframe
                    title="Admin HTML Paper Preview"
                    srcDoc={htmlContent}
                    sandbox="allow-scripts allow-forms"
                    className="w-full h-[460px] bg-white border-0"
                  />
                </div>
              )}
            </div>
          )}

          {/* Save / Publish Bar */}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-60 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-300" aria-hidden="true" />
              {saving
                ? 'Saving Exam...'
                : editingExamId
                ? 'Save Changes'
                : published
                ? 'Publish Exam to Student Portal'
                : 'Save Draft'}
            </button>
          </div>
        </form>
      )}

      {/* STUDIO TAB 2: MANAGE EXAMS */}
      {studioTab === 'manage' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-slate-900">
              All Mock Exams &amp; Interactive HTML Papers ({exams.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                resetBuilder();
                setStudioTab('builder');
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              <Plus className="w-4 h-4" />
              New Exam / Quiz
            </button>
          </div>

          {exams.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">No mock exams uploaded yet</p>
              <p className="text-xs text-slate-500">
                Use the AI Quiz &amp; HTML Builder to create 5–180 MCQ papers or upload an HTML interactive exam.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {exams.map((exam) => {
                const count = attemptsPerExam.get(exam.id) || 0;
                return (
                  <li
                    key={exam.id}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            exam.published ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {exam.published ? 'Published' : 'Draft'}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-slate-700">
                          {exam.mode === 'html' ? 'In-App HTML Test' : 'AI MCQ Paper'}
                        </span>
                        <span>·</span>
                        <span className="font-mono-tabular text-slate-600">
                          {exam.questionCount} MCQs · {exam.timerMinutes} min
                        </span>
                        <span>·</span>
                        <span className="font-mono-tabular text-emerald-800 font-semibold">
                          {count} attempt{count === 1 ? '' : 's'}
                        </span>
                      </div>
                      <h4 className="font-display text-base font-bold text-slate-900 truncate">
                        {exam.title}
                      </h4>
                      <p className="text-xs text-slate-500 truncate">{exam.subjects}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadExamForEdit(exam)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleMdcatExamPublished(exam);
                          showToast(
                            exam.published ? 'Exam hidden from students' : 'Exam published',
                            'success'
                          );
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {exam.published ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Hide
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Publish
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteMdcatExam(exam.id);
                          showToast('Exam deleted', 'success', exam.title);
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* STUDIO TAB 3: STUDENT RANKS & PREDICTIONS ANALYTICS */}
      {studioTab === 'ranks' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-600" aria-hidden="true" />
                  Student Leaderboard, Ranks &amp; MDCAT /180 Score Predictions
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically ranks students across quizzes &amp; full-length 180-MCQ mock tests and estimates projected MDCAT marks out of 180.
                </p>
              </div>
            </div>

            {rankings.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                No student exam submissions recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-3">Rank</th>
                      <th className="py-2.5 pr-3">Student Name</th>
                      <th className="py-2.5 pr-3 text-right">Attempts</th>
                      <th className="py-2.5 pr-3 text-right">Full Papers</th>
                      <th className="py-2.5 pr-3 text-right">Avg %</th>
                      <th className="py-2.5 pr-3 text-right">Best %</th>
                      <th className="py-2.5 text-right">Predicted MDCAT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rankings.map((row) => (
                      <tr key={row.studentUid} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-3 font-mono-tabular font-bold text-emerald-900">
                          #{row.rank}
                        </td>
                        <td className="py-3 pr-3 font-semibold text-slate-900">
                          {row.studentName}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-tabular text-slate-700">
                          {row.attemptsCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-tabular text-slate-700">
                          {row.fullLengthCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-tabular text-slate-700">
                          {row.avgPercentage}%
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-tabular font-semibold text-emerald-700">
                          {row.bestPercentage}%
                        </td>
                        <td className="py-3 text-right font-mono-tabular font-bold text-amber-700">
                          {row.predictedMdcat180} / 180
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              Recent Student Exam Submissions ({attempts.length})
            </h3>
            {attempts.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">No recent attempts yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {attempts.slice(0, 60).map((att) => (
                  <li
                    key={att.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {att.studentName} · <span className="text-emerald-800">{att.examTitle}</span>
                      </p>
                      <p className="text-slate-500 font-mono-tabular">
                        Score: {att.scoreOutOfTotal}/{att.totalQuestions} ({att.percentage}%) · Time:{' '}
                        {formatTimerClock(att.durationSeconds)} · Predicted: {att.predictedMdcat180}/180
                      </p>
                    </div>
                    <span className="font-mono-tabular text-slate-400 shrink-0">
                      {formatTimestampWithTime(att.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
