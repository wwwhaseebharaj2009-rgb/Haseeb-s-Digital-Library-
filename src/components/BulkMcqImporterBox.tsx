import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileJson, Upload } from 'lucide-react';
import {
  parseBulkMcqInput,
  SAMPLE_MCQ_CSV_TEMPLATE,
  SAMPLE_MCQ_JSON_TEMPLATE,
  type ParsedBulkMcqItem,
} from '../lib/mcqImportParser';
import type { FlashcardDifficulty } from '../types/library';

interface BulkMcqImporterBoxProps {
  defaultSubject?: string;
  defaultChapter?: string;
  defaultDifficulty?: FlashcardDifficulty;
  maxItems?: number;
  allowAppend?: boolean;
  busy?: boolean;
  title?: string;
  subtitle?: string;
  onImport: (items: ParsedBulkMcqItem[], mode: 'replace' | 'append') => Promise<void> | void;
}

export function BulkMcqImporterBox({
  defaultSubject = 'Biology',
  defaultChapter = 'General',
  defaultDifficulty = 'Medium',
  maxItems = 180,
  allowAppend = false,
  busy = false,
  title = 'Bulk JSON / CSV Question Importer',
  subtitle = 'Paste JSON or CSV/TSV text, or upload a .csv / .json / .txt question bank file.',
  onImport,
}: BulkMcqImporterBoxProps) {
  const [rawText, setRawText] = useState('');
  const [statusError, setStatusError] = useState('');

  const preview = useMemo(() => {
    if (!rawText.trim()) return null;
    try {
      const parsed = parseBulkMcqInput(rawText, {
        subject: defaultSubject,
        chapter: defaultChapter,
        difficulty: defaultDifficulty,
        maxItems,
      });
      return { ok: true as const, parsed };
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : 'Check JSON or CSV formatting.',
      };
    }
  }, [rawText, defaultSubject, defaultChapter, defaultDifficulty, maxItems]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError('');
    try {
      const content = await file.text();
      setRawText(content);
    } catch {
      setStatusError('Could not read the selected file.');
    }
  };

  const handleSubmit = async (mode: 'replace' | 'append') => {
    setStatusError('');
    if (!preview || !preview.ok || preview.parsed.items.length === 0) {
      setStatusError(
        preview && !preview.ok
          ? preview.message
          : 'Paste valid JSON or CSV questions first.'
      );
      return;
    }
    try {
      await onImport(preview.parsed.items, mode);
      setRawText('');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-display text-sm font-bold text-emerald-950 flex items-center gap-1.5">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            {title}
          </h4>
          <p className="text-[11px] text-slate-600 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setStatusError('');
              setRawText(SAMPLE_MCQ_CSV_TEMPLATE);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3 h-3 text-emerald-700" />
            Sample CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusError('');
              setRawText(SAMPLE_MCQ_JSON_TEMPLATE);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileJson className="w-3 h-3 text-amber-600" />
            Sample JSON
          </button>
          <label className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-50">
            <Upload className="w-3 h-3" />
            Upload .CSV / .JSON
            <input
              type="file"
              accept=".csv,.tsv,.json,.txt,text/csv,application/json,text/plain"
              onChange={(e) => void handleFilePick(e)}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      <textarea
        rows={5}
        value={rawText}
        onChange={(e) => {
          setStatusError('');
          setRawText(e.target.value);
        }}
        placeholder={`Paste CSV: question,optionA,optionB,optionC,optionD,correct,subject,chapter,difficulty,explanation\nOR paste JSON: [{"question":"...","options":["A","B","C","D"],"correctOption":"B","explanation":"..."}]`}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono focus:border-emerald-700 focus:outline-none"
      />

      {preview && (
        <div
          className={`rounded-xl px-3 py-2 text-xs ${
            preview.ok && preview.parsed.items.length > 0
              ? 'bg-white border border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border border-amber-200 text-amber-950'
          }`}
        >
          {preview.ok ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                Detected {preview.parsed.format.toUpperCase()} ·{' '}
                <strong className="font-mono-tabular">{preview.parsed.items.length}</strong> ready MCQ(s)
                {preview.parsed.skippedRows > 0
                  ? ` (${preview.parsed.skippedRows} incomplete skipped)`
                  : ''}
              </span>
            </div>
          ) : (
            <span>{preview.message}</span>
          )}
        </div>
      )}

      {statusError && (
        <p className="text-xs font-semibold text-rose-700">{statusError}</p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {rawText.trim() && (
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setStatusError('');
            }}
            className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Clear
          </button>
        )}
        {allowAppend ? (
          <>
            <button
              type="button"
              disabled={busy || !preview?.ok || preview.parsed.items.length === 0}
              onClick={() => void handleSubmit('append')}
              className="min-h-[36px] rounded-xl border border-emerald-700 bg-white px-3.5 text-xs font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
            >
              {busy ? 'Importing...' : 'Append to List'}
            </button>
            <button
              type="button"
              disabled={busy || !preview?.ok || preview.parsed.items.length === 0}
              onClick={() => void handleSubmit('replace')}
              className="min-h-[36px] rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {busy ? 'Importing...' : 'Load & Replace MCQs'}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy || !preview?.ok || preview.parsed.items.length === 0}
            onClick={() => void handleSubmit('replace')}
            className="min-h-[38px] rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {busy ? 'Importing...' : 'Import CSV / JSON Batch'}
          </button>
        )}
      </div>
    </div>
  );
}
