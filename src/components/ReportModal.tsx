import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { submitContentReport } from '../lib/communityService';
import { FIELD_LIMITS, REPORT_REASONS } from '../lib/validation';
import type { ReportReason, ReportTargetType } from '../types/library';

export interface ReportTargetPayload {
  targetType: ReportTargetType;
  targetId: string;
  parentId?: string;
  targetPreview: string;
  targetAuthorUid: string;
  currentPostFlaggedCount?: number;
}

interface ReportModalProps {
  target: ReportTargetPayload | null;
  reporterUid: string;
  reporterName: string;
  onClose: () => void;
}

export function ReportModal({
  target,
  reporterUid,
  reporterName,
  onClose,
}: ReportModalProps) {
  const { showToast } = useToast();
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await submitContentReport({
        targetType: target.targetType,
        targetId: target.targetId,
        parentId: target.parentId,
        targetPreview: target.targetPreview,
        targetAuthorUid: target.targetAuthorUid,
        reportedByUid: reporterUid,
        reportedByName: reporterName,
        reason,
        details,
        currentPostFlaggedCount: target.currentPostFlaggedCount,
      });
      showToast(
        'Report submitted',
        'success',
        'Administrators will review this item promptly.'
      );
      setDetails('');
      onClose();
    } catch (error) {
      showToast(
        'Could not submit report',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-700">
            <Flag className="w-5 h-5" aria-hidden="true" />
            <h2 id="report-modal-title" className="font-display text-lg font-bold text-slate-900">
              Report Content
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 rounded-xl bg-slate-50 border border-slate-200 p-3 line-clamp-3">
          {target.targetPreview || 'Selected community content'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Reason for Report *
            </label>
            <div className="space-y-1.5">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm cursor-pointer transition-colors ${
                    reason === r
                      ? 'border-emerald-700 bg-emerald-50/70 font-semibold text-emerald-950'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="text-emerald-700"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Additional Details (optional)
            </label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.communityReport.detailsMax}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Explain what is misleading or inappropriate..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-xl bg-rose-700 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
