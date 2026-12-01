import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { askMdcatBlazeAiStream, generateMdcatStudyImage } from '../lib/aiTutorService';
import { compressCommunityImageToDataUrl } from '../lib/coverUtils';
import { generateSafeId } from '../lib/validation';
import type { AiTutorMessage, AppView } from '../types/library';
import { downloadStudyDiagramAsPng, RichTutorContent } from './AiTutorView';

interface FloatingAiTutorProps {
  activeView: AppView;
  hidden?: boolean;
  hasDesktopOwnerDock?: boolean;
  studentContextSummary?: string;
  onOpenFullTutor: () => void;
}

const FLOATING_PROMPTS = [
  'Draw a labeled human nephron diagram for MDCAT Biology',
  'Solve an MCQ step-by-step and explain why wrong options are traps',
  'Give high-yield Biology mnemonics for enzymes & cofactors',
  'Explain Faraday law & Lenz law formulas for MDCAT Physics',
  'Suggest what I should revise today based on my performance',
];

export function FloatingAiTutor({
  activeView,
  hidden = false,
  hasDesktopOwnerDock = false,
  studentContextSummary = '',
  onOpenFullTutor,
}: FloatingAiTutorProps) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [subject, setSubject] = useState('Biology');
  const [messages, setMessages] = useState<AiTutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imagePreviewName, setImagePreviewName] = useState<string>('');
  const [visualAidMode, setVisualAidMode] = useState(false);
  const [zoomedDiagram, setZoomedDiagram] = useState<{ url: string; caption: string; id: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open, minimized]);

  useEffect(() => {
    if (!zoomedDiagram) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedDiagram(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedDiagram]);

  // Hide inside exam runner, full-screen DM, or full AI Tutor page
  if (!firebaseUser || hidden || activeView === 'ai-tutor') {
    return null;
  }

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Select an image file', 'error', 'PNG, JPEG, or WebP question photos work best.');
      return;
    }
    try {
      const compressed = await compressCommunityImageToDataUrl(file, 960, 240000);
      setImageDataUrl(compressed);
      setImagePreviewName(file.name);
    } catch {
      showToast('Could not read image', 'error', 'Try another image under 10 MB.');
    }
  };

  const handleGenerateVisualAid = async (topicText: string) => {
    const clean = topicText.trim();
    if (!clean || loading) return;

    const userMsg: AiTutorMessage = {
      id: generateSafeId('ftu'),
      role: 'user',
      text: `[Visual Aid Request] ${clean}`,
      createdAt: Date.now(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await generateMdcatStudyImage({
        prompt: clean,
        subject,
        aspectRatio: '4:3',
      });
      const assistantMsg: AiTutorMessage = {
        id: generateSafeId('fta'),
        role: 'assistant',
        text: res.caption || `Generated study visual aid for **${clean}** (${subject}).`,
        imageUrl: res.imageUrl,
        imagePrompt: clean,
        createdAt: Date.now(),
      };
      setMessages([...nextHistory, assistantMsg]);
    } catch (err) {
      showToast(
        'Visual aid unavailable',
        'error',
        err instanceof Error ? err.message : 'Unable to generate study visual aid.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (rawText: string) => {
    const clean = rawText.trim();
    if ((!clean && !imageDataUrl) || loading) return;

    if (visualAidMode && !imageDataUrl) {
      await handleGenerateVisualAid(clean);
      return;
    }

    const userText = clean || 'Solve the question in this uploaded photo step by step.';
    const userMsg: AiTutorMessage = {
      id: generateSafeId('ftu'),
      role: 'user',
      text: userText,
      imageUrl: imageDataUrl || undefined,
      createdAt: Date.now(),
    };

    const assistantId = generateSafeId('fta');
    const placeholderReply: AiTutorMessage = {
      id: assistantId,
      role: 'assistant',
      text: 'Thinking...',
      createdAt: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholderReply]);
    setInput('');

    let imageBase64 = '';
    let imageMimeType = '';
    if (imageDataUrl) {
      const m = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m) {
        imageMimeType = m[1];
        imageBase64 = m[2];
      }
    }
    setImageDataUrl('');
    setImagePreviewName('');
    setLoading(true);

    try {
      const reply = await askMdcatBlazeAiStream(
        {
          prompt: userText,
          subject,
          mode: 'tutor',
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          imageBase64: imageBase64 || undefined,
          imageMimeType: imageMimeType || undefined,
          studentContext: studentContextSummary || undefined,
        },
        {
          onDelta: (partialText) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, text: partialText } : m))
            );
          },
        }
      );

      const assistantMsg: AiTutorMessage = {
        id: assistantId,
        role: 'assistant',
        text: reply.text,
        citations: reply.citations,
        ...(reply.imageUrl ? { imageUrl: reply.imageUrl } : {}),
        ...(reply.imagePrompt ? { imagePrompt: reply.imagePrompt } : {}),
        createdAt: Date.now(),
      };
      setMessages([...nextHistory, assistantMsg]);
    } catch (err) {
      setMessages(nextHistory);
      showToast(
        'AI Tutor unavailable',
        'error',
        err instanceof Error ? err.message : 'Please try again in a moment.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore clipboard restriction
    }
  };

  // Dock positioning cleanly clears mobile bottom nav (5 tabs) and desktop Owner dock
  const fabPositionClass = hasDesktopOwnerDock
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 lg:bottom-20 lg:right-5'
    : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 lg:bottom-6 lg:right-6';

  return (
    <>
      {/* Floating Chat Drawer / Window */}
      {open && (
        <div
          className={`fixed z-50 ${
            minimized
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 lg:bottom-6 lg:right-6 w-72'
              : 'inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-5 sm:w-[410px] lg:bottom-6'
          }`}
          role="dialog"
          aria-label="Floating AI Tutor"
        >
          <div className="rounded-2xl border border-emerald-900/20 bg-white shadow-2xl overflow-hidden flex flex-col">
            {/* Header */}
            <div className="bg-emerald-950 text-white px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0 shadow-sm">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold leading-tight truncate">
                    AI Tutor · MDCAT Blaze
                  </p>
                  <p className="text-[10px] text-emerald-200 truncate">
                    {studentContextSummary
                      ? 'Weakness-aware coaching active'
                      : 'Instant concepts, MCQs & numericals'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenFullTutor();
                  }}
                  title="Open Full AI Tutor Workspace"
                  className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-900 transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMinimized((m) => !m)}
                  title={minimized ? 'Expand' : 'Minimize'}
                  className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-900 transition-colors"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Close AI Tutor"
                  className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-900 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!minimized && (
              <>
                {/* Compact Toolbar */}
                <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                  <select
                    aria-label="AI Tutor subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                  >
                    {['Biology', 'Chemistry', 'Physics', 'English', 'Logical Reasoning', 'General MDCAT'].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      )
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    disabled={messages.length === 0}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-rose-700 disabled:opacity-40"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                </div>

                {/* Messages */}
                <div className="h-[340px] max-h-[54vh] overflow-y-auto p-3.5 space-y-3 bg-[#FCFBF7]">
                  {messages.length === 0 ? (
                    <div className="space-y-3 py-2">
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Ask anything from MDCAT Biology, Chemistry, Physics, English, or Logical Reasoning—or snap/upload a question photo.
                      </p>
                      <div className="space-y-1.5">
                        {FLOATING_PROMPTS.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void handleSend(q)}
                            className="w-full text-left rounded-xl border border-emerald-900/10 bg-white hover:bg-emerald-50 px-3 py-2 text-xs font-medium text-slate-800 transition-colors"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((msg, idx) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[90%] rounded-2xl p-3 space-y-2 ${
                            msg.role === 'user'
                              ? 'bg-emerald-800 text-white'
                              : 'bg-white border border-slate-200 text-slate-900 shadow-xs'
                          }`}
                        >
                          {msg.role === 'user' && msg.imageUrl && (
                            <img
                              src={msg.imageUrl}
                              alt="Uploaded question"
                              className="max-h-40 rounded-lg object-contain bg-slate-50"
                            />
                          )}
                          {msg.role === 'user' ? (
                            <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                          ) : (
                            <RichTutorContent text={msg.text} />
                          )}
                          {msg.role === 'assistant' && msg.imageUrl && (
                            <div className="rounded-xl border border-emerald-900/15 bg-[#FCFBF7] p-2 space-y-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomedDiagram({
                                    url: msg.imageUrl!,
                                    caption: msg.imagePrompt || 'MDCAT Study Visual Aid',
                                    id: msg.id,
                                  })
                                }
                                className="block w-full rounded-lg overflow-hidden bg-white cursor-zoom-in"
                                title="Click to zoom diagram"
                              >
                                <img
                                  src={msg.imageUrl}
                                  alt={msg.imagePrompt || 'MDCAT Study Visual Aid'}
                                  className="w-full max-h-56 object-contain rounded-lg"
                                />
                              </button>
                              <div className="flex items-center justify-between gap-2 text-[10px]">
                                <span className="text-slate-500 truncate flex-1 min-w-0">
                                  {msg.imagePrompt || 'Study Visual Aid'}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setZoomedDiagram({
                                        url: msg.imageUrl!,
                                        caption: msg.imagePrompt || 'MDCAT Study Visual Aid',
                                        id: msg.id,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    <Maximize2 className="w-3 h-3" />
                                    Zoom
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void downloadStudyDiagramAsPng(
                                        msg.imageUrl!,
                                        `mdcat-blaze-visual-${msg.id}`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2 py-1 font-bold text-white hover:bg-emerald-900"
                                  >
                                    <Download className="w-3 h-3" />
                                    PNG
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                          {msg.role === 'assistant' && (
                            <div className="pt-1 flex items-center justify-end gap-3">
                              {!msg.imageUrl && (
                                <button
                                  type="button"
                                  disabled={loading}
                                  onClick={() => {
                                    const prevUser = messages[idx - 1];
                                    const topic =
                                      prevUser?.role === 'user'
                                        ? prevUser.text.replace(/^\[Visual Aid Request\]\s*/, '')
                                        : msg.text.slice(0, 180);
                                    void handleGenerateVisualAid(topic.slice(0, 280));
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:text-amber-900 disabled:opacity-40"
                                >
                                  <ImageIcon className="w-3 h-3" />
                                  Visualize
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCopy(msg.id, msg.text)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-emerald-800"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-700" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}

                  {loading && (
                    <div className="flex justify-start">
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                        {visualAidMode
                          ? 'Generating study visual aid...'
                          : 'Solving with MDCAT Blaze AI...'}
                      </div>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend(input);
                  }}
                  className="p-2.5 border-t border-slate-200 bg-white space-y-2"
                >
                  {imageDataUrl && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-950">
                      <span className="truncate font-medium">
                        Question image attached: {imagePreviewName || 'Photo'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setImageDataUrl('');
                          setImagePreviewName('');
                        }}
                        className="text-rose-700 font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleImagePick}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Upload question photo"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-300 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 shrink-0"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisualAidMode((v) => !v)}
                      title={visualAidMode ? 'Switch to text Q&A mode' : 'Create Study Image / Diagram'}
                      aria-pressed={visualAidMode}
                      className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border shrink-0 transition-colors ${
                        visualAidMode
                          ? 'border-amber-500 bg-amber-400 text-emerald-950'
                          : 'border-slate-300 text-slate-700 hover:bg-amber-50 hover:text-amber-900'
                      }`}
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>
                    <textarea
                      rows={1}
                      maxLength={3000}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend(input);
                        }
                      }}
                      placeholder={
                        visualAidMode
                          ? `Describe ${subject} diagram to generate...`
                          : `Ask ${subject} doubt, MCQ, or say "draw..."`
                      }
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="submit"
                      disabled={loading || (!input.trim() && !imageDataUrl)}
                      className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl disabled:opacity-40 shrink-0 ${
                        visualAidMode
                          ? 'bg-amber-400 text-emerald-950 hover:bg-amber-300'
                          : 'bg-emerald-800 text-white hover:bg-emerald-900'
                      }`}
                      aria-label={visualAidMode ? 'Generate Visual Aid' : 'Send to AI Tutor'}
                    >
                      {visualAidMode ? <ImageIcon className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Independent Circular Floating Action Button */}
      {!open && (
        <div className={`fixed z-40 group ${fabPositionClass}`}>
          <div className="pointer-events-none absolute right-14 top-1/2 -translate-y-1/2 hidden sm:group-hover:flex items-center rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white whitespace-nowrap shadow-md">
            AI Tutor
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setMinimized(false);
            }}
            aria-label="Open AI Tutor"
            title="AI Tutor"
            className="relative w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-emerald-900 text-amber-300 shadow-lg ring-2 ring-amber-400/70 hover:bg-emerald-800 hover:scale-105 active:scale-95 transition-all flex items-center justify-center"
          >
            <span
              className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping"
              style={{ animationDuration: '3.2s' }}
              aria-hidden="true"
            />
            <Sparkles className="relative w-6 h-6" aria-hidden="true" />
          </button>
        </div>
      )}

      {zoomedDiagram && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedDiagram(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged Study Visual Aid"
        >
          <div
            className="w-full max-w-3xl rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {zoomedDiagram.caption}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void downloadStudyDiagramAsPng(
                      zoomedDiagram.url,
                      `mdcat-blaze-visual-${zoomedDiagram.id}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PNG
                </button>
                <button
                  type="button"
                  onClick={() => setZoomedDiagram(null)}
                  aria-label="Close diagram preview"
                  className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[#FCFBF7] flex items-center justify-center">
              <img
                src={zoomedDiagram.url}
                alt={zoomedDiagram.caption}
                className="max-w-full max-h-[72vh] object-contain rounded-xl bg-white shadow-xs"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
