import { jsPDF } from 'jspdf';
import type {
  AiWeaknessPlan,
  ChapterWeaknessStat,
  FlashcardProgress,
  MdcatExamAttempt,
  MistakeNotebookEntry,
  PerformanceTrendPoint,
  PracticeSessionRecord,
  SubjectWeaknessStat,
  WeaknessSummaryReport,
} from '../types/library';

function classifyAccuracy(accuracy: number): 'Weak' | 'Average' | 'Strong' {
  if (accuracy < 60) return 'Weak';
  if (accuracy < 80) return 'Average';
  return 'Strong';
}

export function buildWeaknessSummary(params: {
  examAttempts: MdcatExamAttempt[];
  practiceSessions: PracticeSessionRecord[];
  mistakes: MistakeNotebookEntry[];
  flashcardProgress: Record<string, FlashcardProgress>;
}): WeaknessSummaryReport {
  const { examAttempts, practiceSessions, mistakes, flashcardProgress } = params;

  const subjectTotals = new Map<string, { attempted: number; correct: number; wrong: number }>();
  const chapterTotals = new Map<
    string,
    { subject: string; chapter: string; attempted: number; correct: number; wrong: number }
  >();

  // 1. Aggregate verified exam attempts (per-subject breakdown)
  for (const attempt of examAttempts) {
    if (attempt.mode !== 'mcq') continue;
    for (const s of attempt.subjectBreakdown || []) {
      const subj = s.subject || 'Biology';
      const cur = subjectTotals.get(subj) || { attempted: 0, correct: 0, wrong: 0 };
      const attemptCount = Math.max(s.correct + s.wrong, s.total || 0);
      cur.attempted += attemptCount;
      cur.correct += s.correct || 0;
      cur.wrong += s.wrong || 0;
      subjectTotals.set(subj, cur);
    }
  }

  // 2. Aggregate verified practice drill sessions (subject + chapter breakdown)
  for (const session of practiceSessions) {
    for (const ch of session.chapterBreakdown || []) {
      const subj = ch.subject || 'Biology';
      const chapterName = ch.chapter || `${subj} Practice`;

      const curSubj = subjectTotals.get(subj) || { attempted: 0, correct: 0, wrong: 0 };
      curSubj.attempted += ch.total || 0;
      curSubj.correct += ch.correct || 0;
      curSubj.wrong += ch.wrong || 0;
      subjectTotals.set(subj, curSubj);

      const chKey = `${subj}__${chapterName}`;
      const curCh = chapterTotals.get(chKey) || {
        subject: subj,
        chapter: chapterName,
        attempted: 0,
        correct: 0,
        wrong: 0,
      };
      curCh.attempted += ch.total || 0;
      curCh.correct += ch.correct || 0;
      curCh.wrong += ch.wrong || 0;
      chapterTotals.set(chKey, curCh);
    }
  }

  // 3. Fold recurring mistakes & chapter-level mistake signals from mistake_notebook
  const recurringByChapter = new Map<string, number>();
  for (const m of mistakes) {
    const chKey = `${m.subject}__${m.chapter}`;
    if (m.wrongCount >= 2 || (!m.revised && m.wrongCount >= 1)) {
      recurringByChapter.set(chKey, (recurringByChapter.get(chKey) || 0) + (m.wrongCount >= 2 ? 1 : 0));
    }
    // If a mistake came from a mock exam without chapter breakdown in practiceSessions, ensure chapter is represented honestly
    if (!chapterTotals.has(chKey)) {
      chapterTotals.set(chKey, {
        subject: m.subject,
        chapter: m.chapter,
        attempted: m.wrongCount + m.retryCorrectCount,
        correct: m.retryCorrectCount,
        wrong: m.wrongCount,
      });
    }
  }

  const subjectStats: SubjectWeaknessStat[] = Array.from(subjectTotals.entries())
    .map(([subject, data]) => {
      const accuracy =
        data.attempted > 0 ? Math.round((data.correct / data.attempted) * 100) : 0;
      return {
        subject,
        attempted: data.attempted,
        correct: data.correct,
        wrong: data.wrong,
        accuracy,
        tier: classifyAccuracy(accuracy),
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy);

  const chapterStats: ChapterWeaknessStat[] = Array.from(chapterTotals.entries())
    .map(([key, data]) => {
      const accuracy =
        data.attempted > 0 ? Math.round((data.correct / data.attempted) * 100) : 0;
      return {
        key,
        subject: data.subject,
        chapter: data.chapter,
        attempted: data.attempted,
        correct: data.correct,
        wrong: data.wrong,
        accuracy,
        tier: classifyAccuracy(accuracy),
        recurringMistakes: recurringByChapter.get(key) || 0,
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy || b.wrong - a.wrong);

  const weakChapters = chapterStats.filter((c) => c.tier === 'Weak');
  const averageChapters = chapterStats.filter((c) => c.tier === 'Average');
  const strongChapters = chapterStats.filter((c) => c.tier === 'Strong');

  const recurringMistakes = mistakes
    .filter((m) => m.wrongCount >= 2 || (!m.revised && m.retryCount > m.retryCorrectCount))
    .sort((a, b) => b.wrongCount - a.wrongCount);

  // 4. Chronological performance trend across exams & practice sessions
  const trendPoints: PerformanceTrendPoint[] = [
    ...examAttempts.map((a) => ({
      label: a.examTitle.slice(0, 22),
      sourceType: 'exam' as const,
      percentage: a.percentage,
      timestampMs: a.createdAt?.toMillis?.() ?? 0,
    })),
    ...practiceSessions.map((p) => ({
      label: `${p.subjectFilter} Drill`.slice(0, 22),
      sourceType: 'practice' as const,
      percentage: p.accuracy,
      timestampMs: p.createdAt?.toMillis?.() ?? 0,
    })),
  ]
    .filter((pt) => pt.timestampMs > 0)
    .sort((a, b) => a.timestampMs - b.timestampMs)
    .slice(-16);

  const totalQuestionsAttempted = subjectStats.reduce((sum, s) => sum + s.attempted, 0);
  const totalCorrect = subjectStats.reduce((sum, s) => sum + s.correct, 0);
  const overallAccuracy =
    totalQuestionsAttempted > 0 ? Math.round((totalCorrect / totalQuestionsAttempted) * 100) : 0;

  const progressValues = Object.values(flashcardProgress);
  const masteredFlashcardsCount = progressValues.filter((p) => p.status === 'mastered').length;
  const studiedFlashcardsCount = progressValues.filter((p) => p.status !== 'pending').length;

  const hasData =
    examAttempts.length > 0 || practiceSessions.length > 0 || mistakes.length > 0;

  return {
    hasData,
    totalQuestionsAttempted,
    overallAccuracy,
    examAttemptsCount: examAttempts.length,
    practiceSessionsCount: practiceSessions.length,
    totalMistakes: mistakes.length,
    revisedMistakesCount: mistakes.filter((m) => m.revised).length,
    recurringMistakesCount: recurringMistakes.length,
    masteredFlashcardsCount,
    studiedFlashcardsCount,
    subjectStats,
    chapterStats,
    weakChapters,
    averageChapters,
    strongChapters,
    recurringMistakes,
    trendPoints,
  };
}

export function buildStudentContextSummary(report: WeaknessSummaryReport): string {
  if (!report.hasData) return '';
  const weakList = report.weakChapters
    .slice(0, 5)
    .map((c) => `${c.subject} - ${c.chapter} (${c.accuracy}% accuracy)`)
    .join('; ');
  const subjList = report.subjectStats
    .map((s) => `${s.subject}: ${s.accuracy}% (${s.correct}/${s.attempted})`)
    .join(', ');
  return [
    `Overall MCQ Accuracy: ${report.overallAccuracy}% across ${report.totalQuestionsAttempted} attempted questions.`,
    `Mock Exams Completed: ${report.examAttemptsCount} | Practice Drills: ${report.practiceSessionsCount}.`,
    subjList ? `Subject Breakdown: ${subjList}.` : '',
    weakList ? `Weakest Chapters (<60%): ${weakList}.` : '',
    `Mistake Notebook: ${report.totalMistakes} saved (${report.revisedMistakesCount} revised, ${report.recurringMistakesCount} recurring).`,
    `Flashcards Mastered: ${report.masteredFlashcardsCount}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export async function generateAiWeaknessPlan(input: {
  studentName: string;
  report: WeaknessSummaryReport;
}): Promise<AiWeaknessPlan> {
  const { report, studentName } = input;
  const response = await fetch('/api/ai/weakness-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      studentName,
      subjectStats: report.subjectStats,
      chapterStats: report.chapterStats.slice(0, 20),
      recurringMistakes: report.recurringMistakes.slice(0, 10).map((m) => ({
        subject: m.subject,
        chapter: m.chapter,
        wrongCount: m.wrongCount,
        question: m.question.slice(0, 160),
      })),
      trendSummary: report.trendPoints
        .map((p) => `${p.label}: ${p.percentage}%`)
        .join(' -> '),
    }),
  });
  const data = (await response.json()) as AiWeaknessPlan & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || 'Could not generate AI revision schedule.');
  }
  return data;
}

export function downloadWeaknessReportPdf(params: {
  studentName: string;
  report: WeaknessSummaryReport;
  aiPlan?: AiWeaknessPlan | null;
}): void {
  const { studentName, report, aiPlan } = params;
  const docPdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = docPdf.internal.pageSize.getWidth();
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      docPdf.addPage();
      y = 48;
    }
  };

  docPdf.setFillColor(6, 78, 59);
  docPdf.rect(0, 0, pageWidth, 84, 'F');
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(18);
  docPdf.text("Haseeb's Digital Library — MDCAT Blaze Performance Report", 36, 38);
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(11);
  docPdf.text(
    `Student: ${studentName}  ·  Generated ${new Date().toLocaleDateString()}`,
    36,
    60
  );

  y = 112;
  docPdf.setTextColor(15, 23, 42);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(13);
  docPdf.text('Verified Overall Summary', 36, y);
  y += 18;
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(10.5);
  docPdf.text(
    `Overall Accuracy: ${report.overallAccuracy}%  |  Total Questions: ${report.totalQuestionsAttempted}  |  Mock Exams: ${report.examAttemptsCount}  |  Practice Drills: ${report.practiceSessionsCount}`,
    36,
    y
  );
  y += 16;
  docPdf.text(
    `Mistake Notebook: ${report.totalMistakes} saved (${report.revisedMistakesCount} revised, ${report.recurringMistakesCount} recurring)  |  Mastered Flashcards: ${report.masteredFlashcardsCount}`,
    36,
    y
  );
  y += 26;

  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(12.5);
  docPdf.text('Subject-Wise Readiness', 36, y);
  y += 16;
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(10);
  for (const s of report.subjectStats) {
    ensureSpace(18);
    docPdf.text(
      `• ${s.subject}: ${s.accuracy}% (${s.correct}/${s.attempted}) — [${s.tier}]`,
      44,
      y
    );
    y += 15;
  }
  y += 12;

  if (report.weakChapters.length > 0) {
    ensureSpace(40);
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(12.5);
    docPdf.text('Priority Weak Chapters (<60% Accuracy)', 36, y);
    y += 16;
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(10);
    for (const ch of report.weakChapters.slice(0, 12)) {
      ensureSpace(18);
      docPdf.text(
        `• ${ch.subject} · ${ch.chapter}: ${ch.accuracy}% (${ch.correct}/${ch.attempted})`,
        44,
        y
      );
      y += 15;
    }
    y += 12;
  }

  if (aiPlan) {
    ensureSpace(60);
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(12.5);
    docPdf.text('AI Personalized Revision Plan', 36, y);
    y += 16;
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(10);
    const verdictLines = docPdf.splitTextToSize(aiPlan.overallVerdict, pageWidth - 72);
    for (const line of verdictLines) {
      ensureSpace(14);
      docPdf.text(line, 36, y);
      y += 14;
    }
    y += 8;
    for (const day of aiPlan.weeklySchedule.slice(0, 7)) {
      ensureSpace(28);
      const dayLines = docPdf.splitTextToSize(
        `${day.day} (${day.targetMinutes} min · ${day.focus}): ${day.task}`,
        pageWidth - 84
      );
      for (const l of dayLines) {
        ensureSpace(14);
        docPdf.text(l, 44, y);
        y += 14;
      }
      y += 4;
    }
  }

  docPdf.save(`mdcat-blaze-performance-report-${Date.now()}.pdf`);
}
