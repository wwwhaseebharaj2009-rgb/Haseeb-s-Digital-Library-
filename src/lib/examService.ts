import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { generateSafeId, ID_PATTERN, sanitizeText } from './validation';
import type {
  ExamAnswerRecord,
  ExamLeaderboardOverride,
  ExamSubjectBreakdown,
  MdcatExam,
  MdcatExamAttempt,
  MdcatExamMode,
  MdcatMcqQuestion,
  MdcatPredictionSummary,
  StudentExamRankRow,
} from '../types/library';

interface RawExamDoc {
  id: string;
  title: string;
  description: string;
  mode: MdcatExamMode;
  questionCount: number;
  timerMinutes: number;
  subjects: string;
  paperSourceUrl?: string;
  keySourceUrl?: string;
  aiInstructions?: string;
  negativeMarking: boolean;
  questionsJson: string;
  htmlContent: string;
  published: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

interface RawAttemptDoc {
  id: string;
  examId: string;
  examTitle: string;
  studentUid: string;
  studentName: string;
  mode: MdcatExamMode;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  scoreOutOfTotal: number;
  percentage: number;
  predictedMdcat180: number;
  durationSeconds: number;
  subjectBreakdownJson: string;
  answersJson: string;
  createdAt: Timestamp | null;
}

function parseQuestionsJson(raw: string): MdcatMcqQuestion[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((q): q is Record<string, unknown> => typeof q === 'object' && q !== null)
      .map((q, idx) => {
        const opts = Array.isArray(q.options)
          ? q.options.map((o) => String(o || '').trim()).slice(0, 4)
          : [];
        while (opts.length < 4) opts.push(`Option ${String.fromCharCode(65 + opts.length)}`);
        const ci = Number(q.correctIndex);
        return {
          number: Number.isInteger(Number(q.number)) ? Number(q.number) : idx + 1,
          question: String(q.question || '').trim(),
          options: opts,
          correctIndex: Number.isInteger(ci) && ci >= 0 && ci <= 3 ? ci : 0,
          subject: String(q.subject || 'Biology').trim(),
          explanation: String(q.explanation || '').trim(),
        };
      });
  } catch {
    return [];
  }
}

function mapExamDoc(id: string, data: RawExamDoc): MdcatExam {
  const questions = parseQuestionsJson(data.questionsJson || '[]');
  return {
    id,
    title: data.title,
    description: data.description || '',
    mode: data.mode === 'html' ? 'html' : 'mcq',
    questionCount: data.questionCount || questions.length || 1,
    timerMinutes: data.timerMinutes || 180,
    subjects: data.subjects || 'MDCAT Full Syllabus',
    paperSourceUrl: data.paperSourceUrl || '',
    keySourceUrl: data.keySourceUrl || '',
    aiInstructions: data.aiInstructions || '',
    negativeMarking: Boolean(data.negativeMarking),
    questions,
    htmlContent: data.htmlContent || '',
    published: Boolean(data.published),
    createdBy: data.createdBy,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapAttemptDoc(id: string, data: RawAttemptDoc): MdcatExamAttempt {
  let subjectBreakdown: ExamSubjectBreakdown[] = [];
  let answers: ExamAnswerRecord[] = [];
  try {
    const parsedSb = JSON.parse(data.subjectBreakdownJson || '[]');
    if (Array.isArray(parsedSb)) subjectBreakdown = parsedSb;
  } catch {
    subjectBreakdown = [];
  }
  try {
    const parsedAns = JSON.parse(data.answersJson || '[]');
    if (Array.isArray(parsedAns)) answers = parsedAns;
  } catch {
    answers = [];
  }

  return {
    id,
    examId: data.examId,
    examTitle: data.examTitle,
    studentUid: data.studentUid,
    studentName: data.studentName,
    mode: data.mode === 'html' ? 'html' : 'mcq',
    totalQuestions: data.totalQuestions,
    answeredCount: data.answeredCount,
    correctCount: data.correctCount,
    wrongCount: data.wrongCount,
    scoreOutOfTotal: data.scoreOutOfTotal,
    percentage: data.percentage,
    predictedMdcat180: data.predictedMdcat180,
    durationSeconds: data.durationSeconds,
    subjectBreakdown,
    answers,
    createdAt: data.createdAt ?? null,
  };
}

export function subscribeExams(
  isAdmin: boolean,
  onData: (exams: MdcatExam[]) => void
): Unsubscribe {
  const path = 'mdcat_exams';
  const q = isAdmin
    ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(80))
    : query(collection(db, path), where('published', '==', true), limit(60));

  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => mapExamDoc(d.id, d.data() as RawExamDoc))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllExamAttempts(
  onData: (attempts: MdcatExamAttempt[]) => void
): Unsubscribe {
  const path = 'mdcat_exam_attempts';
  const q = query(collection(db, path), where('totalQuestions', '>=', 1), limit(400));

  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => mapAttemptDoc(d.id, d.data() as RawAttemptDoc))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function saveMdcatExam(input: {
  id?: string;
  title: string;
  description: string;
  mode: MdcatExamMode;
  questionCount: number;
  timerMinutes: number;
  subjects: string;
  paperSourceUrl?: string;
  keySourceUrl?: string;
  aiInstructions?: string;
  negativeMarking: boolean;
  questions: MdcatMcqQuestion[];
  htmlContent: string;
  published: boolean;
  createdBy: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.createdBy)) {
    throw new Error('Administrator authentication is required.');
  }
  const examId = input.id && ID_PATTERN.test(input.id) ? input.id : generateSafeId('exam');
  const safeCount =
    input.mode === 'mcq'
      ? Math.min(180, Math.max(1, input.questions.length || input.questionCount))
      : Math.min(180, Math.max(1, Math.round(input.questionCount || 180)));
  const safeTimer = Math.min(300, Math.max(1, Math.round(input.timerMinutes || 180)));

  const questionsJson =
    input.mode === 'mcq'
      ? JSON.stringify(input.questions.slice(0, 180)).slice(0, 645000)
      : '[]';
  const htmlContent =
    input.mode === 'html' ? input.htmlContent.slice(0, 645000) : '';

  const payload = {
    id: examId,
    title: sanitizeText(input.title || 'MDCAT Mock Paper', 200),
    description: sanitizeText(input.description || '', 2000),
    mode: input.mode,
    questionCount: safeCount,
    timerMinutes: safeTimer,
    subjects: sanitizeText(input.subjects || 'Biology, Chemistry, Physics, English, Logical Reasoning', 300),
    paperSourceUrl: sanitizeText(input.paperSourceUrl || '', 2000),
    keySourceUrl: sanitizeText(input.keySourceUrl || '', 2000),
    aiInstructions: sanitizeText(input.aiInstructions || '', 4000),
    negativeMarking: Boolean(input.negativeMarking),
    questionsJson,
    htmlContent,
    published: Boolean(input.published),
  };

  if (input.id) {
    try {
      await updateDoc(doc(db, 'mdcat_exams', examId), {
        title: payload.title,
        description: payload.description,
        mode: payload.mode,
        questionCount: payload.questionCount,
        timerMinutes: payload.timerMinutes,
        subjects: payload.subjects,
        paperSourceUrl: payload.paperSourceUrl,
        keySourceUrl: payload.keySourceUrl,
        aiInstructions: payload.aiInstructions,
        negativeMarking: payload.negativeMarking,
        questionsJson: payload.questionsJson,
        htmlContent: payload.htmlContent,
        published: payload.published,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `mdcat_exams/${examId}`);
    }
    return examId;
  }

  try {
    await setDoc(doc(db, 'mdcat_exams', examId), {
      ...payload,
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `mdcat_exams/${examId}`);
  }
  return examId;
}

export async function toggleMdcatExamPublished(exam: MdcatExam): Promise<void> {
  try {
    await updateDoc(doc(db, 'mdcat_exams', exam.id), {
      published: !exam.published,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `mdcat_exams/${exam.id}`);
  }
}

export async function deleteMdcatExam(examId: string): Promise<void> {
  if (!ID_PATTERN.test(examId)) return;
  try {
    await deleteDoc(doc(db, 'mdcat_exams', examId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `mdcat_exams/${examId}`);
  }
}

export async function submitMdcatExamAttempt(input: {
  exam: MdcatExam;
  studentUid: string;
  studentName: string;
  answers: ExamAnswerRecord[];
  durationSeconds: number;
  existingAttemptsForStudent: MdcatExamAttempt[];
  manualHtmlCorrectCount?: number;
}): Promise<MdcatExamAttempt> {
  if (!ID_PATTERN.test(input.studentUid) || !ID_PATTERN.test(input.exam.id)) {
    throw new Error('Sign in to save your exam attempt and rank.');
  }

  const attemptId = generateSafeId('att');
  const totalQuestions = Math.min(180, Math.max(1, input.exam.questionCount || input.exam.questions.length || 1));

  let answeredCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let scoreOutOfTotal = 0;
  let subjectBreakdown: ExamSubjectBreakdown[] = [];

  if (input.exam.mode === 'mcq' && input.exam.questions.length > 0) {
    const subjStats = new Map<string, { total: number; correct: number; wrong: number; unanswered: number }>();

    input.exam.questions.forEach((q, idx) => {
      const rec = input.answers[idx];
      const subj = q.subject || 'Biology';
      const entry = subjStats.get(subj) || { total: 0, correct: 0, wrong: 0, unanswered: 0 };
      entry.total += 1;

      if (!rec || rec.selectedIndex === null || rec.selectedIndex === undefined) {
        entry.unanswered += 1;
      } else {
        answeredCount += 1;
        if (rec.selectedIndex === q.correctIndex) {
          correctCount += 1;
          entry.correct += 1;
        } else {
          wrongCount += 1;
          entry.wrong += 1;
        }
      }
      subjStats.set(subj, entry);
    });

    scoreOutOfTotal = input.exam.negativeMarking
      ? Number(Math.max(-totalQuestions, correctCount - wrongCount * 0.25).toFixed(2))
      : correctCount;

    subjectBreakdown = Array.from(subjStats.entries()).map(([subject, s]) => ({
      subject,
      total: s.total,
      correct: s.correct,
      wrong: s.wrong,
      unanswered: s.unanswered,
      accuracy: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    }));
  } else {
    // HTML interactive test self-report or completion tracking
    const manualCorrect = Math.min(
      totalQuestions,
      Math.max(0, Math.round(input.manualHtmlCorrectCount ?? totalQuestions))
    );
    answeredCount = totalQuestions;
    correctCount = manualCorrect;
    wrongCount = Math.max(0, totalQuestions - manualCorrect);
    scoreOutOfTotal = manualCorrect;
  }

  const percentage = Math.min(
    100,
    Math.max(0, Math.round((Math.max(0, scoreOutOfTotal) / totalQuestions) * 100))
  );

  const syntheticDraft: MdcatExamAttempt = {
    id: attemptId,
    examId: input.exam.id,
    examTitle: input.exam.title,
    studentUid: input.studentUid,
    studentName: sanitizeText(input.studentName, 120),
    mode: input.exam.mode,
    totalQuestions,
    answeredCount,
    correctCount,
    wrongCount,
    scoreOutOfTotal,
    percentage,
    predictedMdcat180: Math.round((percentage / 100) * 180),
    durationSeconds: Math.max(0, Math.min(36000, Math.round(input.durationSeconds))),
    subjectBreakdown,
    answers: input.answers,
    createdAt: null,
  };

  const updatedPrediction = computeMdcatPrediction([
    syntheticDraft,
    ...input.existingAttemptsForStudent,
  ]);
  const predictedMdcat180 = updatedPrediction.predictedScore180;

  const trimmedAnswers = input.answers.slice(0, 180).map((a) => ({
    number: a.number,
    selectedIndex: a.selectedIndex,
    correctIndex: a.correctIndex,
    markedForReview: Boolean(a.markedForReview),
    ...(a.note ? { note: a.note.slice(0, 200) } : {}),
  }));

  const payload = {
    id: attemptId,
    examId: input.exam.id,
    examTitle: sanitizeText(input.exam.title, 200),
    studentUid: input.studentUid,
    studentName: sanitizeText(input.studentName, 120),
    mode: input.exam.mode,
    totalQuestions,
    answeredCount,
    correctCount,
    wrongCount,
    scoreOutOfTotal,
    percentage,
    predictedMdcat180,
    durationSeconds: syntheticDraft.durationSeconds,
    subjectBreakdownJson: JSON.stringify(subjectBreakdown).slice(0, 4900),
    answersJson: JSON.stringify(trimmedAnswers).slice(0, 79000),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'mdcat_exam_attempts', attemptId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `mdcat_exam_attempts/${attemptId}`);
  }

  return {
    ...syntheticDraft,
    predictedMdcat180,
  };
}

export function computeMdcatPrediction(attempts: MdcatExamAttempt[]): MdcatPredictionSummary {
  if (attempts.length === 0) {
    return {
      predictedScore180: 0,
      confidenceLabel: 'Early Baseline',
      rangeLow180: 0,
      rangeHigh180: 0,
      attemptsCount: 0,
      fullLengthCount: 0,
      avgPercentage: 0,
      bestPercentage: 0,
      trendDelta: 0,
      subjectReadiness: [],
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  let bestPercentage = 0;
  let sumPercentage = 0;
  let fullLengthCount = 0;

  const subjAggregate = new Map<
    string,
    { total: number; correct: number; wrong: number; unanswered: number }
  >();

  attempts.forEach((att, idx) => {
    sumPercentage += att.percentage;
    if (att.percentage > bestPercentage) bestPercentage = att.percentage;
    if (att.totalQuestions >= 100) fullLengthCount += 1;

    // Weight full-length papers more strongly + recent attempts slightly higher
    const lengthWeight =
      att.totalQuestions >= 150 ? 3.0 : att.totalQuestions >= 80 ? 2.0 : att.totalQuestions >= 30 ? 1.3 : 1.0;
    const recencyWeight = idx < 3 ? 1.2 : 1.0;
    const weight = lengthWeight * recencyWeight;

    weightedSum += (att.percentage / 100) * weight;
    totalWeight += weight;

    att.subjectBreakdown.forEach((sb) => {
      const existing = subjAggregate.get(sb.subject) || {
        total: 0,
        correct: 0,
        wrong: 0,
        unanswered: 0,
      };
      existing.total += sb.total;
      existing.correct += sb.correct;
      existing.wrong += sb.wrong;
      existing.unanswered += sb.unanswered;
      subjAggregate.set(sb.subject, existing);
    });
  });

  const weightedRatio = totalWeight > 0 ? weightedSum / totalWeight : 0;
  const predictedScore180 = Math.min(180, Math.max(0, Math.round(weightedRatio * 180)));
  const avgPercentage = Math.round(sumPercentage / attempts.length);

  let trendDelta = 0;
  if (attempts.length >= 2) {
    const latest = attempts[0].percentage;
    const priorAvg =
      attempts.slice(1).reduce((acc, item) => acc + item.percentage, 0) / (attempts.length - 1);
    trendDelta = Math.round(latest - priorAvg);
  }

  const confidenceLabel: MdcatPredictionSummary['confidenceLabel'] =
    fullLengthCount >= 2 || attempts.length >= 5
      ? 'High Confidence'
      : attempts.length >= 2
      ? 'Developing'
      : 'Early Baseline';

  const margin = confidenceLabel === 'High Confidence' ? 6 : confidenceLabel === 'Developing' ? 10 : 14;
  const rangeLow180 = Math.max(0, predictedScore180 - margin);
  const rangeHigh180 = Math.min(180, predictedScore180 + margin);

  const subjectReadiness: ExamSubjectBreakdown[] = Array.from(subjAggregate.entries()).map(
    ([subject, s]) => ({
      subject,
      total: s.total,
      correct: s.correct,
      wrong: s.wrong,
      unanswered: s.unanswered,
      accuracy: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    })
  );

  return {
    predictedScore180,
    confidenceLabel,
    rangeLow180,
    rangeHigh180,
    attemptsCount: attempts.length,
    fullLengthCount,
    avgPercentage,
    bestPercentage,
    trendDelta,
    subjectReadiness,
  };
}

function findLeaderboardOverride(
  studentUid: string,
  examId: string,
  overrides: ExamLeaderboardOverride[]
): ExamLeaderboardOverride | undefined {
  const exact = overrides.find((o) => o.studentUid === studentUid && o.examId === examId);
  if (exact) return exact;
  return overrides.find((o) => o.studentUid === studentUid && o.examId === '__global__');
}

export function computeExamRankings(
  attempts: MdcatExamAttempt[],
  overrides: ExamLeaderboardOverride[] = [],
  includeHiddenForAdmin = false
): StudentExamRankRow[] {
  const byStudent = new Map<string, MdcatExamAttempt[]>();
  attempts.forEach((att) => {
    const specificOverride = findLeaderboardOverride(att.studentUid, att.examId, overrides);
    if (!includeHiddenForAdmin && specificOverride?.hiddenFromLeaderboard) {
      return;
    }
    const list = byStudent.get(att.studentUid) || [];
    list.push(att);
    byStudent.set(att.studentUid, list);
  });

  const rows: Omit<StudentExamRankRow, 'rank'>[] = [];
  byStudent.forEach((studentAttempts, studentUid) => {
    const globalOverride = overrides.find(
      (o) => o.studentUid === studentUid && o.examId === '__global__'
    );
    if (!includeHiddenForAdmin && globalOverride?.hiddenFromLeaderboard) {
      return;
    }
    const latestName =
      globalOverride?.customDisplayName?.trim() ||
      studentAttempts[0]?.studentName ||
      'Student';
    const pred = computeMdcatPrediction(studentAttempts);
    const bestDur = studentAttempts.reduce(
      (min, item) => (item.durationSeconds > 0 && item.durationSeconds < min ? item.durationSeconds : min),
      Number.MAX_SAFE_INTEGER
    );

    rows.push({
      studentUid,
      studentName: latestName,
      attemptsCount: pred.attemptsCount,
      fullLengthCount: pred.fullLengthCount,
      bestPercentage: pred.bestPercentage,
      avgPercentage: pred.avgPercentage,
      predictedMdcat180: pred.predictedScore180,
      bestDurationSeconds: bestDur === Number.MAX_SAFE_INTEGER ? 0 : bestDur,
    });
  });

  rows.sort((a, b) => {
    if (b.predictedMdcat180 !== a.predictedMdcat180) {
      return b.predictedMdcat180 - a.predictedMdcat180;
    }
    if (b.avgPercentage !== a.avgPercentage) {
      return b.avgPercentage - a.avgPercentage;
    }
    if (b.bestPercentage !== a.bestPercentage) {
      return b.bestPercentage - a.bestPercentage;
    }
    return a.bestDurationSeconds - b.bestDurationSeconds;
  });

  return rows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}

export function getRankForExamAttempt(
  attempt: MdcatExamAttempt,
  allAttempts: MdcatExamAttempt[],
  overrides: ExamLeaderboardOverride[] = []
): { rank: number; totalParticipants: number; hiddenFromLeaderboard?: boolean } {
  const sameExam = allAttempts.filter((a) => a.examId === attempt.examId);
  const myOverride = findLeaderboardOverride(attempt.studentUid, attempt.examId, overrides);
  if (myOverride?.hiddenFromLeaderboard) {
    return { rank: 0, totalParticipants: 0, hiddenFromLeaderboard: true };
  }

  // Best attempt per student on this exam
  const bestByUid = new Map<string, MdcatExamAttempt>();
  sameExam.forEach((item) => {
    const ov = findLeaderboardOverride(item.studentUid, attempt.examId, overrides);
    if (ov?.hiddenFromLeaderboard) return;
    const prev = bestByUid.get(item.studentUid);
    if (
      !prev ||
      item.percentage > prev.percentage ||
      (item.percentage === prev.percentage && item.durationSeconds < prev.durationSeconds)
    ) {
      bestByUid.set(item.studentUid, item);
    }
  });

  if (!bestByUid.has(attempt.studentUid)) {
    bestByUid.set(attempt.studentUid, attempt);
  }

  const sorted = Array.from(bestByUid.values()).sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    return a.durationSeconds - b.durationSeconds;
  });

  const idx = sorted.findIndex((a) => a.studentUid === attempt.studentUid);
  return {
    rank: idx >= 0 ? idx + 1 : 1,
    totalParticipants: sorted.length,
    hiddenFromLeaderboard: false,
  };
}

export async function fetchHtmlFromUrlApi(url: string): Promise<string> {
  const res = await fetch('/api/exams/fetch-html', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = (await res.json()) as { html?: string; error?: string };
  if (!res.ok || !data.html) {
    throw new Error(data.error || 'Could not load HTML file from that URL.');
  }
  return data.html;
}

export async function generateExamViaAiBatches(input: {
  title: string;
  questionCount: number;
  timerMinutes: number;
  aiInstructions: string;
  paperUrl: string;
  keyUrl: string;
  paperText: string;
  keyText: string;
  paperFileBase64?: string;
  paperFileMime?: string;
  keyFileBase64?: string;
  keyFileMime?: string;
  onProgress?: (status: {
    batchIndex: number;
    totalBatches: number;
    generatedCount: number;
    targetCount: number;
  }) => void;
}): Promise<{
  suggestedTitle: string;
  suggestedTimerMinutes?: number;
  questions: MdcatMcqQuestion[];
}> {
  const targetCount = Math.min(180, Math.max(5, Math.round(input.questionCount || 180)));
  const batchSize = 45;
  const totalBatches = Math.ceil(targetCount / batchSize);
  const collected: MdcatMcqQuestion[] = [];
  let suggestedTitle = '';
  let suggestedTimerMinutes: number | undefined;

  for (let b = 0; b < totalBatches; b += 1) {
    const startNumber = b * batchSize + 1;
    const remaining = targetCount - b * batchSize;
    const currentBatchCount = Math.min(batchSize, remaining);

    input.onProgress?.({
      batchIndex: b + 1,
      totalBatches,
      generatedCount: collected.length,
      targetCount,
    });

    const res = await fetch('/api/exams/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        questionCount: targetCount,
        timerMinutes: input.timerMinutes,
        aiInstructions: input.aiInstructions,
        paperUrl: input.paperUrl,
        keyUrl: input.keyUrl,
        paperText: input.paperText,
        keyText: input.keyText,
        paperFileBase64: input.paperFileBase64,
        paperFileMime: input.paperFileMime,
        keyFileBase64: input.keyFileBase64,
        keyFileMime: input.keyFileMime,
        startNumber,
        batchCount: currentBatchCount,
      }),
    });

    const data = (await res.json()) as {
      suggestedTitle?: string;
      suggestedTimerMinutes?: number;
      questions?: MdcatMcqQuestion[];
      error?: string;
    };

    if (!res.ok) {
      throw new Error(data.error || `Failed on batch ${b + 1} of ${totalBatches}.`);
    }

    if (b === 0) {
      suggestedTitle = data.suggestedTitle || '';
      suggestedTimerMinutes = data.suggestedTimerMinutes;
    }

    const batchQuestions = Array.isArray(data.questions) ? data.questions : [];
    batchQuestions.forEach((q, idx) => {
      collected.push({
        number: startNumber + idx,
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        subject: q.subject,
        explanation: q.explanation,
      });
    });

    input.onProgress?.({
      batchIndex: b + 1,
      totalBatches,
      generatedCount: collected.length,
      targetCount,
    });
  }

  return {
    suggestedTitle,
    suggestedTimerMinutes,
    questions: collected,
  };
}

export async function explainMcqViaAi(input: {
  question: string;
  options: string[];
  correctIndex: number;
  selectedIndex: number | null;
  subject: string;
  studentName: string;
}): Promise<{ whyWrong: string; whyRight: string; keyTakeaway: string }> {
  const res = await fetch('/api/exams/explain-mcq', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    whyWrong?: string;
    whyRight?: string;
    keyTakeaway?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not generate AI explanation.');
  }
  return {
    whyWrong: data.whyWrong || '',
    whyRight: data.whyRight || '',
    keyTakeaway: data.keyTakeaway || '',
  };
}
