import React, { useState } from 'react';
import {
  CheckCircle2,
  History,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  Zap,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  clearAppStudioRevisions,
  DEFAULT_APP_STUDIO_CONFIG,
  deleteAppStudioRevision,
  generateAppStudioPromptPatch,
  saveAppStudioConfig,
} from '../lib/meritService';
import type { AppStudioConfig } from '../types/library';

interface AppStudioUpdaterPanelProps {
  config: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  ownerUid: string;
  ownerName: string;
}

const PORTAL_TARGET_OPTIONS = [
  { value: 'exams', label: 'Mock Exams & Tests' },
  { value: 'practice', label: 'Practice & Daily Drills' },
  { value: 'library', label: 'Books, PDFs & Notes Library' },
  { value: 'videos', label: 'Video Lectures' },
  { value: 'voice-lectures', label: 'Live Voice Lectures' },
  { value: 'spoken-english', label: 'Spoken English Studio' },
  { value: 'merit-search', label: 'Smart Merit Search' },
  { value: 'announcements', label: 'Announcements & Notices' },
  { value: 'ai-tutor', label: 'AI Study Tutor' },
  { value: 'study-hub', label: 'Study Tracker' },
  { value: 'flashcards', label: 'Flashcards' },
  { value: 'mistakes', label: 'Mistake Notebook' },
  { value: 'doubts', label: 'Doubts Board' },
  { value: 'community', label: 'Student Community' },
];

const QUICK_PROMPT_SUGGESTIONS = [
  'Mock test shuru ho gaya hai, banner on karo aur Mock Exams open button lagao',
  'New Biology book library mein upload hui hai, Book notification banner on karo',
  'नई किताब और टेस्ट की सूचना बैनर में चालू करो',
  'Turn off the notice banner right now',
];

export function AppStudioUpdaterPanel({
  config,
  ownerUid,
  ownerName,
}: AppStudioUpdaterPanelProps) {
  const { showToast } = useToast();

  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [preview, setPreview] = useState<{
    prompt: string;
    summary: string;
    nextConfig: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  } | null>(null);

  const buildMergedConfig = (
    patch: Partial<AppStudioConfig>
  ): Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'> => ({
    ...config,
    ...patch,
    enabledShortcuts:
      Array.isArray(patch.enabledShortcuts) && patch.enabledShortcuts.length > 0
        ? patch.enabledShortcuts
        : config.enabledShortcuts,
  });

  const handleGenerate = async (e: React.FormEvent, applyImmediately = false) => {
    e.preventDefault();
    if (generating || applying || prompt.trim().length < 3) return;
    setGenerating(true);
    setPreview(null);
    try {
      const result = await generateAppStudioPromptPatch(prompt.trim(), config);
      const nextConfig = buildMergedConfig(result.patch);

      if (applyImmediately) {
        await saveAppStudioConfig({
          nextConfig,
          prompt: prompt.trim(),
          summary: result.summary,
          ownerUid,
          ownerName,
        });
        setPrompt('');
        showToast('Live update applied immediately', 'success', result.summary);
      } else {
        setPreview({
          prompt: prompt.trim(),
          summary: result.summary,
          nextConfig,
        });
      }
    } catch (err) {
      showToast(
        'App Studio prompt error',
        'error',
        err instanceof Error ? err.message : 'Unable to generate live update.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleApply = async () => {
    if (!preview || applying) return;
    setApplying(true);
    try {
      await saveAppStudioConfig({
        nextConfig: preview.nextConfig,
        prompt: preview.prompt,
        summary: preview.summary,
        ownerUid,
        ownerName,
      });
      setPreview(null);
      setPrompt('');
      showToast('Live app configuration updated', 'success', preview.summary);
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setApplying(false);
    }
  };

  const handleRevertRevision = async (snapshotJson: string, revPrompt: string) => {
    if (applying) return;
    setApplying(true);
    try {
      const parsed = JSON.parse(snapshotJson) as Partial<AppStudioConfig>;
      await saveAppStudioConfig({
        nextConfig: {
          ...config,
          ...parsed,
        },
        prompt: `Revert: ${revPrompt}`,
        summary: 'Reverted app configuration to selected revision.',
        ownerUid,
        ownerName,
      });
      showToast('Reverted to selected revision', 'success');
    } catch (err) {
      showToast('Revert failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setApplying(false);
    }
  };

  const handleResetDefaults = async () => {
    if (applying) return;
    setApplying(true);
    try {
      await saveAppStudioConfig({
        nextConfig: {
          ...DEFAULT_APP_STUDIO_CONFIG,
          revisions: config.revisions,
        },
        prompt: 'Reset live layout configuration to defaults',
        summary: 'Restored default hero text, notice banner, and shortcuts.',
        ownerUid,
        ownerName,
      });
      showToast('Restored default homepage & banner settings', 'success');
    } catch (err) {
      showToast('Reset failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setApplying(false);
    }
  };

  const handleDeleteRevision = async (revisionId: string) => {
    if (applying) return;
    setApplying(true);
    try {
      await deleteAppStudioRevision({
        currentConfig: config,
        revisionId,
        ownerUid,
        ownerName,
      });
      showToast('Prompt update entry deleted', 'info');
    } catch (err) {
      showToast('Could not delete revision', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setApplying(false);
    }
  };

  const handleClearAllRevisions = async () => {
    if (applying || config.revisions.length === 0) return;
    setApplying(true);
    try {
      await clearAppStudioRevisions({
        currentConfig: config,
        ownerUid,
        ownerName,
      });
      showToast('Cleared all AI prompt update history', 'info');
    } catch (err) {
      showToast('Could not clear history', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setApplying(false);
    }
  };

  const updatePreviewField = <K extends keyof AppStudioConfig>(
    key: K,
    value: AppStudioConfig[K]
  ) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            nextConfig: {
              ...prev.nextConfig,
              [key]: value,
            },
          }
        : null
    );
  };

  return (
    <section className="rounded-2xl border border-amber-300 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800">
            <Wand2 className="w-4 h-4 text-amber-600" aria-hidden="true" />
            INBUILT APP STUDIO PROMPT UPDATER (OWNER ONLY)
          </div>
          <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
            Modify Live Portal Banners, Links &amp; Shortcuts in English, Hindi or Urdu
          </h3>
          <p className="text-xs text-slate-600">
            Write in English, Hindi (हिंदी), Hinglish, or Urdu. Notice banners automatically route to
            the right place — Mock Exams, Book Library, an external Test Link, Smart Merit Search,
            or plain text notice — with instant apply or preview and 1-click rollback.
          </p>
        </div>

        <button
          type="button"
          disabled={applying}
          onClick={() => void handleResetDefaults()}
          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Defaults
        </button>
      </div>

      {/* Multilingual Quick Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPT_SUGGESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => setPrompt(sample)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 text-left"
          >
            {sample}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void handleGenerate(e, false)} className="space-y-3">
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='English, Hindi या Hinglish में लिखें — e.g. "Mock test ka banner lagao aur Open Mock Exams button rakho", "Is test link ka banner lagao: https://...", ya "Naya book upload hua hai Library ka notice on karo"'
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500">
            Current Banner:{' '}
            <strong>
              {config.noticeBannerEnabled
                ? `Active (${
                    config.noticeBannerActionType === 'url'
                      ? config.noticeBannerTargetUrl || 'Link'
                      : config.noticeBannerActionType === 'portal'
                        ? config.noticeBannerTargetTab || 'Portal'
                        : 'Text Only'
                  }) — "${config.noticeBannerText}"`
                : 'Off'}
            </strong>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generating || applying || prompt.trim().length < 3}
              onClick={(e) => void handleGenerate(e, true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-4 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-100 disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Zap className="w-4 h-4 text-amber-600" />
              )}
              Apply Directly Live
            </button>
            <button
              type="submit"
              disabled={generating || applying || prompt.trim().length < 3}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 text-xs sm:text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-amber-300" />
              )}
              {generating ? 'Processing...' : 'Preview & Fine-Tune'}
            </button>
          </div>
        </div>
      </form>

      {/* Proposed Changes Preview & Fine-Tune Controls */}
      {preview && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-emerald-950">
              Preview: {preview.summary}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-white border border-emerald-200 p-2.5">
              <p className="text-[10px] font-bold uppercase text-slate-500">Hero Title</p>
              <input
                type="text"
                value={preview.nextConfig.heroTitle}
                onChange={(e) => updatePreviewField('heroTitle', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
              />
            </div>

            <div className="rounded-xl bg-white border border-emerald-200 p-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase text-slate-500">Notice Banner Status</p>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preview.nextConfig.noticeBannerEnabled}
                    onChange={(e) => updatePreviewField('noticeBannerEnabled', e.target.checked)}
                  />
                  {preview.nextConfig.noticeBannerEnabled ? 'Enabled' : 'Off'}
                </label>
              </div>
              <input
                type="text"
                value={preview.nextConfig.noticeBannerText}
                onChange={(e) => updatePreviewField('noticeBannerText', e.target.value)}
                placeholder="Banner announcement text..."
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
              />
            </div>

            {preview.nextConfig.noticeBannerEnabled && (
              <div className="rounded-xl bg-white border border-emerald-200 p-3 sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Banner Button Destination
                  </label>
                  <select
                    value={preview.nextConfig.noticeBannerActionType || 'none'}
                    onChange={(e) =>
                      updatePreviewField(
                        'noticeBannerActionType',
                        e.target.value as 'none' | 'portal' | 'url'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white"
                  >
                    <option value="none">No Button (Text Notice Only)</option>
                    <option value="portal">Open App Section</option>
                    <option value="url">Open External Test / Book Link</option>
                  </select>
                </div>

                {preview.nextConfig.noticeBannerActionType === 'portal' && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Target App Section
                      </label>
                      <select
                        value={preview.nextConfig.noticeBannerTargetTab || 'library'}
                        onChange={(e) => updatePreviewField('noticeBannerTargetTab', e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white"
                      >
                        {PORTAL_TARGET_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={preview.nextConfig.noticeBannerActionLabel || ''}
                        onChange={(e) => updatePreviewField('noticeBannerActionLabel', e.target.value)}
                        placeholder="e.g. Open Mock Exams"
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                      />
                    </div>
                  </>
                )}

                {preview.nextConfig.noticeBannerActionType === 'url' && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        External Link URL (https://...)
                      </label>
                      <input
                        type="url"
                        value={preview.nextConfig.noticeBannerTargetUrl || ''}
                        onChange={(e) => updatePreviewField('noticeBannerTargetUrl', e.target.value)}
                        placeholder="https://..."
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={preview.nextConfig.noticeBannerActionLabel || ''}
                        onChange={(e) => updatePreviewField('noticeBannerActionLabel', e.target.value)}
                        placeholder="e.g. Open Test Link"
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="rounded-xl bg-white border border-emerald-200 p-2.5 sm:col-span-2">
              <p className="text-[10px] font-bold uppercase text-slate-500">Hero Subtitle</p>
              <input
                type="text"
                value={preview.nextConfig.heroSubtitle}
                onChange={(e) => updatePreviewField('heroSubtitle', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={() => void handleApply()}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {applying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-300" />
              )}
              Apply Update Live
            </button>
          </div>
        </div>
      )}

      {/* Revision History */}
      {config.revisions.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              Recent Live Revisions ({config.revisions.length})
            </p>
            <button
              type="button"
              disabled={applying}
              onClick={() => void handleClearAllRevisions()}
              className="min-h-[28px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <Trash2 className="w-3 h-3" />
              Clear All Updates
            </button>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {config.revisions.map((rev) => (
              <div
                key={rev.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 truncate">{rev.summary}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    &ldquo;{rev.prompt}&rdquo; · {new Date(rev.appliedAtMs).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={applying}
                    onClick={() => void handleRevertRevision(rev.snapshotJson, rev.prompt)}
                    className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Revert
                  </button>
                  <button
                    type="button"
                    disabled={applying}
                    onClick={() => void handleDeleteRevision(rev.id)}
                    aria-label={`Delete prompt update ${rev.summary}`}
                    className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
