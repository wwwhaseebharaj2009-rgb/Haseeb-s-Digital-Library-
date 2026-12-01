import type { FlashcardDifficulty, MdcatMcqQuestion } from '../types/library';
import { MDCAT_CORE_SUBJECTS, sanitizeText } from './validation';

export interface ParsedBulkMcqItem {
  number: number;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  subject: string;
  chapter: string;
  difficulty: FlashcardDifficulty;
  explanation: string;
}

export interface BulkMcqParseResult {
  format: 'json' | 'csv' | 'tsv';
  items: ParsedBulkMcqItem[];
  skippedRows: number;
  warnings: string[];
}

export const SAMPLE_MCQ_CSV_TEMPLATE = [
  'question,optionA,optionB,optionC,optionD,correct,subject,chapter,difficulty,explanation',
  '"Which enzyme catalyzes the rate-limiting step of glycolysis?","Hexokinase","Phosphofructokinase-1","Pyruvate kinase","Aldolase","B","Biology","Bioenergetics","Medium","Phosphofructokinase-1 (PFK-1) converts fructose-6-phosphate to fructose-1,6-bisphosphate and is the primary regulatory enzyme of glycolysis."',
  '"What is the hybridization of the central carbon atom in ethene (C2H4)?","sp","sp2","sp3","dsp2","B","Chemistry","Hydrocarbons","Easy","Each carbon atom in ethene forms three sigma bonds and one pi bond, resulting in sp2 hybridization and trigonal planar geometry."',
  '"According to Lenz law, the direction of induced EMF always opposes:","Magnetic flux","Change in magnetic flux","Electric current","Magnetic field strength","B","Physics","Electromagnetism","Medium","Lenz law reflects conservation of energy: induced EMF opposes the change in magnetic flux that produces it."',
].join('\n');

export const SAMPLE_MCQ_JSON_TEMPLATE = JSON.stringify(
  [
    {
      question: 'Which immunoglobulin crosses the human placenta to provide passive immunity to the fetus?',
      options: ['IgA', 'IgG', 'IgM', 'IgE'],
      correctOption: 'B',
      subject: 'Biology',
      chapter: 'Immunity',
      difficulty: 'Medium',
      explanation: 'IgG is the only antibody class capable of crossing the placental barrier via FcRn receptors.',
    },
    {
      question: 'The SI unit of magnetic flux is:',
      options: ['Tesla', 'Weber', 'Henry', 'Farad'],
      correctIndex: 1,
      subject: 'Physics',
      chapter: 'Electromagnetism',
      difficulty: 'Easy',
      explanation: 'Magnetic flux equals B·A·cos(theta) and is measured in Weber (Wb).',
    },
  ],
  null,
  2
);

export const SAMPLE_FLASHCARD_CSV_TEMPLATE = [
  'subject,chapter,difficulty,front,back,explanation',
  '"Biology","Enzymes","Medium","What is the difference between competitive and non-competitive inhibition?","Competitive binds active site (Km increases, Vmax unchanged); Non-competitive binds allosteric site (Vmax decreases, Km unchanged).","Increasing substrate overcomes competitive inhibition but not non-competitive inhibition."',
  '"Chemistry","Chemical Equilibrium","Easy","State Le Chatelier Principle.","When a system at equilibrium is disturbed, it shifts to counteract the change.","Applies to concentration, pressure/volume, and temperature shifts."',
].join('\n');

export const SAMPLE_FLASHCARD_JSON_TEMPLATE = JSON.stringify(
  [
    {
      subject: 'Biology',
      chapter: 'Bioenergetics',
      difficulty: 'Medium',
      front: 'Net ATP yield per glucose molecule in glycolysis?',
      back: '2 net ATP and 2 NADH',
      explanation: '4 ATP produced minus 2 ATP consumed during the investment phase.',
    },
  ],
  null,
  2
);

function parseDelimitedLine(line: string, delimiter: ',' | '\t' | ';'): string[] {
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

function splitCsvRecords(rawText: string, delimiter: ',' | '\t' | ';'): string[][] {
  const rows: string[][] = [];
  let curLine = '';
  let inQuotes = false;
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch === '"') {
      if (inQuotes && normalized[i + 1] === '"') {
        curLine += '""';
        i += 1;
      } else {
        inQuotes = !inQuotes;
        curLine += ch;
      }
    } else if (ch === '\n' && !inQuotes) {
      if (curLine.trim().length > 0) {
        rows.push(parseDelimitedLine(curLine, delimiter));
      }
      curLine = '';
    } else {
      curLine += ch;
    }
  }
  if (curLine.trim().length > 0) {
    rows.push(parseDelimitedLine(curLine, delimiter));
  }
  return rows;
}

function normalizeSubject(raw: unknown, fallbackSubject: string): string {
  const candidate = String(raw || '').trim();
  if (!candidate) return fallbackSubject;
  const lower = candidate.toLowerCase();
  const matched = MDCAT_CORE_SUBJECTS.find((s) => s.toLowerCase() === lower);
  if (matched) return matched;
  if (lower.includes('bio')) return 'Biology';
  if (lower.includes('chem')) return 'Chemistry';
  if (lower.includes('phys')) return 'Physics';
  if (lower.includes('eng')) return 'English';
  if (lower.includes('logic')) return 'Logical Reasoning';
  return sanitizeText(candidate, 80) || fallbackSubject;
}

function normalizeDifficulty(raw: unknown, fallbackDifficulty: FlashcardDifficulty): FlashcardDifficulty {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'easy') return 'Easy';
  if (val === 'difficult' || val === 'hard') return 'Difficult';
  if (val === 'medium' || val === 'moderate') return 'Medium';
  return fallbackDifficulty;
}

function resolveCorrectIndex(
  rawCorrect: unknown,
  options: [string, string, string, string],
  preferOneBasedNumeric: boolean
): number {
  if (typeof rawCorrect === 'number' && Number.isFinite(rawCorrect)) {
    const n = Math.trunc(rawCorrect);
    if (preferOneBasedNumeric && n >= 1 && n <= 4) return n - 1;
    if (n >= 0 && n <= 3) return n;
    if (n >= 1 && n <= 4) return n - 1;
    return 0;
  }

  const clean = String(rawCorrect ?? '').trim();
  if (!clean) return 0;

  const upper = clean.toUpperCase().replace(/^OPTION\s*/i, '').replace(/[().:\s]/g, '');
  if (upper === 'A') return 0;
  if (upper === 'B') return 1;
  if (upper === 'C') return 2;
  if (upper === 'D') return 3;

  if (/^[0-4]$/.test(upper)) {
    const num = Number(upper);
    if (num === 0) return 0;
    if (preferOneBasedNumeric && num >= 1 && num <= 4) return num - 1;
    if (num >= 0 && num <= 3) return num;
    if (num === 4) return 3;
  }

  const lower = clean.toLowerCase();
  const exactMatch = options.findIndex((o) => o.toLowerCase() === lower);
  if (exactMatch >= 0) return exactMatch;

  return 0;
}

function detectDelimiter(sample: string): ',' | '\t' | ';' {
  const firstLine = sample.split(/\r?\n/, 1)[0] || sample;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  if (tabCount > commaCount && tabCount >= semiCount) return '\t';
  if (semiCount > commaCount && semiCount > 0) return ';';
  return ',';
}

export function parseBulkMcqInput(
  rawInput: string,
  defaults?: {
    subject?: string;
    chapter?: string;
    difficulty?: FlashcardDifficulty;
    maxItems?: number;
  }
): BulkMcqParseResult {
  const defaultSubject = defaults?.subject || 'Biology';
  const defaultChapter = defaults?.chapter || 'General';
  const defaultDifficulty = defaults?.difficulty || 'Medium';
  const maxItems = defaults?.maxItems || 180;

  const trimmed = rawInput.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return { format: 'json', items: [], skippedRows: 0, warnings: ['Input is empty.'] };
  }

  const warnings: string[] = [];
  let skippedRows = 0;

  // Strip optional markdown code fences around JSON or CSV
  const unfenced = trimmed
    .replace(/^```(?:json|csv|tsv|txt)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  // 1. JSON path
  if (unfenced.startsWith('[') || unfenced.startsWith('{')) {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(unfenced);
    } catch (err) {
      throw new Error(
        `Invalid JSON format: ${err instanceof Error ? err.message : 'Check commas and brackets.'}`
      );
    }

    const list: Array<Record<string, unknown>> = Array.isArray(parsedRaw)
      ? parsedRaw
      : typeof parsedRaw === 'object' &&
          parsedRaw !== null &&
          Array.isArray((parsedRaw as { questions?: unknown }).questions)
        ? ((parsedRaw as { questions: Array<Record<string, unknown>> }).questions)
        : typeof parsedRaw === 'object' &&
            parsedRaw !== null &&
            Array.isArray((parsedRaw as { mcqs?: unknown }).mcqs)
          ? ((parsedRaw as { mcqs: Array<Record<string, unknown>> }).mcqs)
          : typeof parsedRaw === 'object' &&
              parsedRaw !== null &&
              Array.isArray((parsedRaw as { items?: unknown }).items)
            ? ((parsedRaw as { items: Array<Record<string, unknown>> }).items)
            : [];

    if (list.length === 0) {
      throw new Error('JSON must be an array of MCQs (or an object containing a "questions" array).');
    }

    const hasExplicitZeroIndex = list.some((r) => {
      const v = r.correctIndex ?? r.correct_index ?? r.answerIndex;
      return v === 0 || v === '0';
    });

    const items: ParsedBulkMcqItem[] = [];
    for (const row of list) {
      if (items.length >= maxItems) break;
      if (!row || typeof row !== 'object') {
        skippedRows += 1;
        continue;
      }

      const question = sanitizeText(
        String(row.question ?? row.stem ?? row.prompt ?? row.statement ?? '').trim(),
        1500
      );

      let rawOpts: string[] = [];
      if (Array.isArray(row.options)) {
        rawOpts = row.options.map((o) => sanitizeText(String(o ?? '').trim(), 400));
      } else {
        rawOpts = [
          sanitizeText(String(row.optionA ?? row.option_a ?? row.optA ?? row.a ?? row.option1 ?? '').trim(), 400),
          sanitizeText(String(row.optionB ?? row.option_b ?? row.optB ?? row.b ?? row.option2 ?? '').trim(), 400),
          sanitizeText(String(row.optionC ?? row.option_c ?? row.optC ?? row.c ?? row.option3 ?? '').trim(), 400),
          sanitizeText(String(row.optionD ?? row.option_d ?? row.optD ?? row.d ?? row.option4 ?? '').trim(), 400),
        ];
      }

      if (!question || rawOpts.filter(Boolean).length < 4) {
        skippedRows += 1;
        continue;
      }
      const options: [string, string, string, string] = [
        rawOpts[0],
        rawOpts[1],
        rawOpts[2],
        rawOpts[3],
      ];

      const rawKey =
        row.correctIndex ??
        row.correct_index ??
        row.answerIndex ??
        row.correctOption ??
        row.correct_option ??
        row.correct ??
        row.answer ??
        row.key ??
        0;

      const preferOneBased =
        row.correctIndex === undefined &&
        row.correct_index === undefined &&
        !hasExplicitZeroIndex;

      const correctIndex = resolveCorrectIndex(rawKey, options, preferOneBased);

      items.push({
        number: items.length + 1,
        question,
        options,
        correctIndex,
        subject: normalizeSubject(row.subject, defaultSubject),
        chapter: sanitizeText(String(row.chapter ?? row.topic ?? defaultChapter).trim(), 120) || defaultChapter,
        difficulty: normalizeDifficulty(row.difficulty, defaultDifficulty),
        explanation: sanitizeText(
          String(row.explanation ?? row.rationale ?? row.reason ?? '').trim(),
          1200
        ),
      });
    }

    if (skippedRows > 0) {
      warnings.push(`Skipped ${skippedRows} incomplete JSON item(s) missing question or 4 options.`);
    }
    return { format: 'json', items, skippedRows, warnings };
  }

  // 2. CSV / TSV path
  const delimiter = detectDelimiter(unfenced);
  const rows = splitCsvRecords(unfenced, delimiter);
  if (rows.length === 0) {
    throw new Error('No rows detected. Paste JSON or CSV lines.');
  }

  const firstLower = rows[0].map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const looksLikeHeader = firstLower.some((c) =>
    [
      'question',
      'stem',
      'prompt',
      'statement',
      'optiona',
      'opta',
      'option1',
      'correct',
      'answer',
      'correctoption',
      'correctindex',
    ].includes(c)
  );

  let dataRows = rows;
  let colMap: {
    question: number;
    optA: number;
    optB: number;
    optC: number;
    optD: number;
    correct: number;
    subject: number;
    chapter: number;
    difficulty: number;
    explanation: number;
  };

  if (looksLikeHeader) {
    dataRows = rows.slice(1);
    const findCol = (aliases: string[]) =>
      firstLower.findIndex((h) => aliases.includes(h));

    colMap = {
      question: findCol(['question', 'stem', 'prompt', 'statement', 'mcq']),
      optA: findCol(['optiona', 'opta', 'option1', 'opt1', 'a']),
      optB: findCol(['optionb', 'optb', 'option2', 'opt2', 'b']),
      optC: findCol(['optionc', 'optc', 'option3', 'opt3', 'c']),
      optD: findCol(['optiond', 'optd', 'option4', 'opt4', 'd']),
      correct: findCol(['correct', 'answer', 'key', 'correctoption', 'correctindex', 'ans', 'rightoption']),
      subject: findCol(['subject', 'category']),
      chapter: findCol(['chapter', 'topic', 'unit']),
      difficulty: findCol(['difficulty', 'level']),
      explanation: findCol(['explanation', 'rationale', 'reason', 'solution', 'notes']),
    };

    if (colMap.question === -1) colMap.question = 0;
    if (colMap.optA === -1) colMap.optA = colMap.question + 1;
    if (colMap.optB === -1) colMap.optB = colMap.optA + 1;
    if (colMap.optC === -1) colMap.optC = colMap.optB + 1;
    if (colMap.optD === -1) colMap.optD = colMap.optC + 1;
    if (colMap.correct === -1) colMap.correct = colMap.optD + 1;
  } else {
    // Positional fallback: either (subject, chapter, difficulty, question, A, B, C, D, correct, explanation) or (question, A, B, C, D, correct, explanation, subject, chapter, difficulty)
    const sampleRow = dataRows[0] || [];
    const firstIsSubject =
      sampleRow.length >= 9 &&
      MDCAT_CORE_SUBJECTS.some((s) => s.toLowerCase() === sampleRow[0].trim().toLowerCase());
    if (firstIsSubject) {
      colMap = {
        subject: 0,
        chapter: 1,
        difficulty: 2,
        question: 3,
        optA: 4,
        optB: 5,
        optC: 6,
        optD: 7,
        correct: 8,
        explanation: 9,
      };
    } else {
      colMap = {
        question: 0,
        optA: 1,
        optB: 2,
        optC: 3,
        optD: 4,
        correct: 5,
        explanation: 6,
        subject: 7,
        chapter: 8,
        difficulty: 9,
      };
    }
  }

  const allNumericKeys = dataRows
    .map((r) => (colMap.correct >= 0 ? (r[colMap.correct] || '').trim() : ''))
    .filter((v) => /^[0-4]$/.test(v));
  const csvHasZero = allNumericKeys.includes('0');

  const items: ParsedBulkMcqItem[] = [];
  for (const r of dataRows) {
    if (items.length >= maxItems) break;
    const question = sanitizeText((r[colMap.question] || '').trim(), 1500);
    const optA = sanitizeText((r[colMap.optA] || '').trim(), 400);
    const optB = sanitizeText((r[colMap.optB] || '').trim(), 400);
    const optC = sanitizeText((r[colMap.optC] || '').trim(), 400);
    const optD = sanitizeText((r[colMap.optD] || '').trim(), 400);

    if (!question || !optA || !optB || !optC || !optD) {
      skippedRows += 1;
      continue;
    }

    const options: [string, string, string, string] = [optA, optB, optC, optD];
    const rawKey = colMap.correct >= 0 ? (r[colMap.correct] || 'A') : 'A';
    const correctIndex = resolveCorrectIndex(rawKey, options, !csvHasZero);

    items.push({
      number: items.length + 1,
      question,
      options,
      correctIndex,
      subject:
        colMap.subject >= 0 && r[colMap.subject]
          ? normalizeSubject(r[colMap.subject], defaultSubject)
          : defaultSubject,
      chapter:
        colMap.chapter >= 0 && r[colMap.chapter]?.trim()
          ? sanitizeText(r[colMap.chapter].trim(), 120)
          : defaultChapter,
      difficulty:
        colMap.difficulty >= 0 && r[colMap.difficulty]
          ? normalizeDifficulty(r[colMap.difficulty], defaultDifficulty)
          : defaultDifficulty,
      explanation:
        colMap.explanation >= 0 && r[colMap.explanation]
          ? sanitizeText(r[colMap.explanation].trim(), 1200)
          : '',
    });
  }

  if (skippedRows > 0) {
    warnings.push(`Skipped ${skippedRows} row(s) that did not have a question + 4 options.`);
  }

  return {
    format: delimiter === '\t' ? 'tsv' : 'csv',
    items,
    skippedRows,
    warnings,
  };
}

export function toMdcatExamQuestions(
  parsed: ParsedBulkMcqItem[],
  startNumber = 1
): MdcatMcqQuestion[] {
  return parsed.map((item, idx) => ({
    number: startNumber + idx,
    question: item.question,
    options: [...item.options],
    correctIndex: item.correctIndex,
    subject: item.subject,
    explanation: item.explanation,
  }));
}
