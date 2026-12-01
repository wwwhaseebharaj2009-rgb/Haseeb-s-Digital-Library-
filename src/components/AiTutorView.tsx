import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  History,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Maximize2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  askMdcatBlazeAiStream,
  deleteAiConversation,
  generateMdcatStudyImage,
  saveAiConversation,
  subscribeMyAiConversations,
  type AiConversationRecord,
} from '../lib/aiTutorService';
import { COMMUNITY_SUBJECTS, generateSafeId } from '../lib/validation';
import type { AiTutorMessage, AppView } from '../types/library';
import { BrandLogo } from './BrandMark';

interface AiTutorViewProps {
  onNavigate: (view: AppView) => void;
}

const TUTOR_MODES = [
  { id: 'tutor', label: 'Concept Tutor' },
  { id: 'mcq', label: 'Hard MCQs' },
  { id: 'short-qa', label: 'Short Q&A' },
  { id: 'revision', label: 'Revision Notes' },
] as const;

const SUGGESTED_PROMPTS = [
  'Explain cardiac cycle phases and ECG waves for MDCAT Biology with a comparison table and high-yield mnemonics.',
  'Generate 2 difficult conceptual MCQs on SN1 vs SN2 reactions with all 4 option explanations.',
  'Summarize Faraday law of electromagnetic induction and Lenz law with MDCAT formulas.',
  'Give high-yield MBBS Foundation differences between Sympathetic and Parasympathetic receptors in a clean table.',
];

const DIAGRAM_SUGGESTIONS = [
  'Labeled human nephron filtration and reabsorption diagram for MDCAT Biology',
  'Wiggers cardiac cycle ECG and heart sound diagram',
  'Krebs cycle ATP, NADH, FADH2 yield biochemical pathway diagram',
  'Sarcomere thin and thick filament sliding filament contraction diagram',
];

export async function downloadStudyDiagramAsPng(imageUrl: string, filenameBase: string): Promise<void> {
  const triggerDownload = (href: string, filename: string) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!imageUrl.startsWith('data:image/svg+xml')) {
    triggerDownload(imageUrl, `${filenameBase}.png`);
    return;
  }

  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('SVG render error'));
      img.src = imageUrl;
    });

    const width = Math.max(img.naturalWidth || 800, 800) * 2;
    const height = Math.max(img.naturalHeight || 600, 600) * 2;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      triggerDownload(imageUrl, `${filenameBase}.svg`);
      return;
    }
    ctx.fillStyle = '#FCFBF7';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    );
    if (!pngBlob) {
      triggerDownload(imageUrl, `${filenameBase}.svg`);
      return;
    }
    const blobUrl = URL.createObjectURL(pngBlob);
    triggerDownload(blobUrl, `${filenameBase}.png`);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
  } catch {
    triggerDownload(imageUrl, `${filenameBase}.svg`);
  }
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={k++} className="font-bold text-slate-950">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={k++} className="italic text-emerald-950">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={k++}
          className="rounded bg-emerald-100/80 px-1.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-emerald-950"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function FlashcardRevealBlock({ question, answer }: { question: string; answer: string }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
          <Layers className="w-3.5 h-3.5" />
          Flashcard
        </span>
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          className="rounded-lg bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-emerald-950 hover:bg-amber-300"
        >
          {revealed ? 'Hide Answer' : 'Reveal Answer'}
        </button>
      </div>
      <p className="text-xs font-bold text-slate-900">{renderInlineFormatting(question)}</p>
      {revealed && (
        <p className="text-xs text-emerald-950 bg-white rounded-lg p-2 border border-amber-200">
          {renderInlineFormatting(answer)}
        </p>
      )}
    </div>
  );
}

export function RichTutorContent({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code / formula block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="rounded-xl bg-slate-900 text-emerald-100 p-3 text-xs font-mono-tabular overflow-x-auto leading-relaxed"
        >
          {codeLines.join('\n')}
        </pre>
      );
      continue;
    }

    // Markdown Table
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|/.test(lines[i + 1].trim())
    ) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseCells(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseCells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="overflow-x-auto rounded-xl border border-emerald-900/15 bg-white"
        >
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-emerald-900 text-white">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3 py-2 font-bold">
                    {renderInlineFormatting(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, ri) => (
                <tr key={ri} className={ri % 2 === 1 ? 'bg-[#F6FAF8]' : 'bg-white'}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2 text-slate-700 align-top">
                      {renderInlineFormatting(r[ci] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Interactive Q:/A: Flashcard pair
    if (/^(?:\*\*)?(?:Q|Flashcard)[:.]\s*/i.test(trimmed) && i + 1 < lines.length && /^(?:\*\*)?A[:.]\s*/i.test(lines[i + 1].trim())) {
      const qText = trimmed.replace(/^(?:\*\*)?(?:Q|Flashcard)[:.]\s*/i, '').replace(/\*\*$/, '');
      const aText = lines[i + 1].trim().replace(/^(?:\*\*)?A[:.]\s*/i, '').replace(/\*\*$/, '');
      i += 2;
      blocks.push(<FlashcardRevealBlock key={`fc-${i}`} question={qText} answer={aText} />);
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      blocks.push(
        <h3
          key={`h-${i}`}
          className={`font-display font-extrabold text-emerald-950 ${
            level === 1 ? 'text-base sm:text-lg pt-1' : level === 2 ? 'text-sm sm:text-base pt-1' : 'text-xs sm:text-sm'
          }`}
        >
          {renderInlineFormatting(content)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Blockquotes / High-Yield Callouts (Mnemonic, Formula, Exam Tip)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const joined = quoteLines.join(' ');
      const isSpecial = /^(mnemonic|formula|exam tip|high yield|key point)/i.test(joined);
      blocks.push(
        <div
          key={`bq-${i}`}
          className={`rounded-xl border p-3 text-xs leading-relaxed flex items-start gap-2 ${
            isSpecial
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
          }`}
        >
          <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>{renderInlineFormatting(joined)}</p>
        </div>
      );
      continue;
    }

    // Bullet List
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-800">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered List
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-slate-800">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard Paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-xs sm:text-sm text-slate-800 leading-relaxed break-words">
        {renderInlineFormatting(trimmed)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2.5">{blocks}</div>;
}

export function AiTutorView({ onNavigate }: AiTutorViewProps) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [subject, setSubject] = useState<string>(COMMUNITY_SUBJECTS[1]); // Biology
  const [mode, setMode] = useState<string>('tutor');
  const [diagramMode, setDiagramMode] = useState(false);
  const [diagramAspectRatio, setDiagramAspectRatio] = useState<'4:3' | '1:1' | '16:9' | '3:4'>('4:3');
  const [zoomedImage, setZoomedImage] = useState<{ url: string; caption: string; id: string } | null>(null);
  const [messages, setMessages] = useState<AiTutorMessage[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [conversations, setConversations] = useState<AiConversationRecord[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!firebaseUser) {
      setConversations([]);
      return;
    }
    return subscribeMyAiConversations(firebaseUser.uid, setConversations);
  }, [firebaseUser]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    if (!zoomedImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedImage]);

  const sendDiagramPrompt = async (promptText: string, baseMessages: AiTutorMessage[]) => {
    if (!firebaseUser) {
      showToast('Sign in required', 'error', 'Please sign in to generate study diagrams.');
      return;
    }
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userMsg: AiTutorMessage = {
      id: generateSafeId('msg'),
      role: 'user',
      text: `[Study Diagram Request] ${clean}`,
      createdAt: Date.now(),
    };
    const nextWithUser = [...baseMessages, userMsg];
    setMessages(nextWithUser);
    setInput('');
    setLoading(true);

    try {
      const result = await generateMdcatStudyImage({
        prompt: clean,
        subject,
        aspectRatio: diagramAspectRatio,
      });
      const assistantMsg: AiTutorMessage = {
        id: generateSafeId('ai'),
        role: 'assistant',
        text: result.caption || `Generated study diagram for **${clean}** (${subject}).`,
        imageUrl: result.imageUrl,
        imagePrompt: clean,
        createdAt: Date.now(),
      };
      const finalMessages = [...nextWithUser, assistantMsg];
      setMessages(finalMessages);

      const firstTitle = finalMessages[0]?.text.slice(0, 70) || `${subject} Study Diagram`;
      const savedId = await saveAiConversation({
        id: activeConvId,
        uid: firebaseUser.uid,
        title: firstTitle,
        messages: finalMessages,
      });
      setActiveConvId(savedId);
    } catch (err) {
      showToast(
        'Diagram generation unavailable',
        'error',
        err instanceof Error ? err.message : 'Unable to generate study diagram.'
      );
    } finally {
      setLoading(false);
    }
  };

  const sendPrompt = async (promptText: string, baseMessages: AiTutorMessage[]) => {
    if (diagramMode) {
      await sendDiagramPrompt(promptText, baseMessages);
      return;
    }
    if (!firebaseUser) {
      showToast('Sign in required', 'error', 'Please sign in to use MDCAT Blaze AI Tutor.');
      return;
    }
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userMsg: AiTutorMessage = {
      id: generateSafeId('msg'),
      role: 'user',
      text: clean,
      createdAt: Date.now(),
    };
    const assistantId = generateSafeId('ai');
    const placeholderAssistant: AiTutorMessage = {
      id: assistantId,
      role: 'assistant',
      text: 'Thinking...',
      createdAt: Date.now(),
    };
    const nextWithUser = [...baseMessages, userMsg];
    setMessages([...nextWithUser, placeholderAssistant]);
    setInput('');
    setLoading(true);

    try {
      let hasStreamedChunk = false;
      const result = await askMdcatBlazeAiStream(
        {
          prompt: clean,
          subject,
          mode,
          history: baseMessages.map((m) => ({ role: m.role, text: m.text })),
        },
        {
          onDelta: (partialText) => {
            hasStreamedChunk = true;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, text: partialText } : m))
            );
          },
        }
      );

      const assistantMsg: AiTutorMessage = {
        id: assistantId,
        role: 'assistant',
        text: result.text || (hasStreamedChunk ? clean : 'Answer generated.'),
        citations: result.citations,
        ...(result.imageUrl ? { imageUrl: result.imageUrl } : {}),
        ...(result.imagePrompt ? { imagePrompt: result.imagePrompt } : {}),
        createdAt: Date.now(),
      };
      const finalMessages = [...nextWithUser, assistantMsg];
      setMessages(finalMessages);

      const firstTitle = finalMessages[0]?.text.slice(0, 70) || `${subject} Study Session`;
      const savedId = await saveAiConversation({
        id: activeConvId,
        uid: firebaseUser.uid,
        title: firstTitle,
        messages: finalMessages,
      });
      setActiveConvId(savedId);
    } catch (err) {
      setMessages(nextWithUser);
      showToast(
        'AI Tutor unavailable',
        'error',
        err instanceof Error ? err.message : 'Unable to reach AI Tutor.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input, messages);
  };

  const handleRegenerateLast = () => {
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const actualIdx = messages.length - 1 - lastUserIdx;
    const lastPrompt = messages[actualIdx].text.replace(/^\[Study Diagram Request\]\s*/, '');
    const prior = messages.slice(0, actualIdx);
    if (messages[actualIdx].text.startsWith('[Study Diagram Request]')) {
      void sendDiagramPrompt(lastPrompt, prior);
    } else {
      void sendPrompt(lastPrompt, prior);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  const handleNewChat = () => {
    setActiveConvId(undefined);
    setMessages([]);
    setHistoryOpen(false);
  };

  if (!firebaseUser) {
    return (
      <section className="max-w-2xl mx-auto px-4 py-14">
        <div className="rounded-3xl border border-emerald-950/10 bg-white p-8 text-center space-y-4 shadow-xs">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">
            MDCAT BLAZE AI Tutor
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in to ask concept questions, generate high-yield comparison tables &amp; diagrams,
            and save your study sessions privately.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="min-h-[44px] inline-flex items-center rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-900"
          >
            Sign In to Open AI Tutor
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 pb-24 lg:pb-10 space-y-5">
      {/* Header Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0">
            <Sparkles className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] font-bold tracking-wider text-amber-300">
              PERSONAL MEDICAL ENTRANCE TUTOR &amp; DIAGRAM STUDIO
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold">
              MDCAT BLAZE AI
            </h1>
            <p className="text-xs text-emerald-100/85">
              Rich Comparison Tables · Mnemonics · Flashcards · AI Study Diagrams · Grounded Citations
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('student')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            <ArrowLeft className="w-4 h-4" />
            Home
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            <History className="w-4 h-4" />
            History ({conversations.length})
          </button>
          <button
            type="button"
            onClick={handleNewChat}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300"
          >
            <MessageSquarePlus className="w-4 h-4" />
            New Chat
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Saved Chat History Sidebar */}
        <aside
          className={`lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-3 ${
            historyOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Saved Tutor Sessions
          </h2>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Your AI study conversations are saved automatically here.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-[480px] overflow-y-auto">
              {conversations.map((conv) => (
                <li
                  key={conv.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs border transition-colors ${
                    activeConvId === conv.id
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 font-semibold'
                      : 'border-transparent hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setMessages(conv.messages);
                      setHistoryOpen(false);
                    }}
                    className="flex-1 text-left truncate"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void deleteAiConversation(conv.id);
                      if (activeConvId === conv.id) handleNewChat();
                    }}
                    aria-label="Delete session"
                    className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Main Tutor Workspace */}
        <div className="lg:col-span-9 rounded-2xl border border-slate-200 bg-white flex flex-col min-h-[560px] max-h-[78vh] overflow-hidden">
          {/* Controls Bar */}
          <div className="p-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {TUTOR_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setDiagramMode(false);
                    setMode(m.id);
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                    !diagramMode && mode === m.id
                      ? 'bg-emerald-800 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDiagramMode((d) => !d)}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  diagramMode
                    ? 'bg-amber-400 text-emerald-950 ring-1 ring-amber-500'
                    : 'bg-amber-50 border border-amber-300 text-amber-950 hover:bg-amber-100'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Create Image / Diagram
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {diagramMode && (
                <select
                  aria-label="Diagram aspect ratio"
                  value={diagramAspectRatio}
                  onChange={(e) =>
                    setDiagramAspectRatio(e.target.value as '4:3' | '1:1' | '16:9' | '3:4')
                  }
                  className="min-h-[36px] rounded-xl border border-amber-300 bg-amber-50/70 px-2.5 py-1 text-xs font-semibold text-amber-950"
                >
                  <option value="4:3">4:3 Standard</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Wide</option>
                  <option value="3:4">3:4 Tall</option>
                </select>
              )}
              <select
                aria-label="Select subject focus"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800"
              >
                {[...COMMUNITY_SUBJECTS, 'FSc Biology', 'FSc Chemistry', 'MBBS Foundations'].map(
                  (subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {messages.length === 0 ? (
              <div className="max-w-2xl mx-auto py-6 space-y-6 text-center">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center mx-auto">
                  {diagramMode ? (
                    <ImageIcon className="w-7 h-7" aria-hidden="true" />
                  ) : (
                    <BookOpen className="w-7 h-7" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {diagramMode
                      ? 'Generate Labeled MDCAT & MBBS Study Diagrams'
                      : 'Ask any MDCAT, FSc, or MBBS Question'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {diagramMode
                      ? 'Describe any anatomical structure, physiological cycle, or organic reaction pathway to generate a clean, downloadable study illustration.'
                      : 'Get structured study tables, mnemonics, flashcards, step-by-step MCQ explanations, and grounded citations.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {(diagramMode ? DIAGRAM_SUGGESTIONS : SUGGESTED_PROMPTS).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() =>
                        void (diagramMode
                          ? sendDiagramPrompt(q, messages)
                          : sendPrompt(q, messages))
                      }
                      className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 hover:bg-emerald-50 p-3.5 text-xs font-medium text-slate-800 leading-relaxed transition-colors"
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
                    className={`max-w-[92%] sm:max-w-[85%] rounded-2xl p-4 space-y-3 ${
                      msg.role === 'user'
                        ? 'bg-emerald-800 text-white'
                        : 'bg-[#FCFBF7] border border-emerald-950/10 text-slate-900'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                    ) : (
                      <RichTutorContent text={msg.text} />
                    )}

                    {msg.role === 'assistant' && msg.imageUrl && (
                      <div className="rounded-2xl border border-emerald-900/15 bg-white p-2.5 space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setZoomedImage({
                              url: msg.imageUrl!,
                              caption: msg.imagePrompt || 'MDCAT Study Diagram',
                              id: msg.id,
                            })
                          }
                          className="block w-full rounded-xl overflow-hidden bg-slate-50 cursor-zoom-in group relative"
                          title="Click to enlarge diagram"
                        >
                          <img
                            src={msg.imageUrl}
                            alt={msg.imagePrompt || 'MDCAT Study Diagram'}
                            className="w-full max-h-96 object-contain rounded-xl bg-slate-50"
                          />
                        </button>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-500 truncate flex-1 min-w-0">
                            {msg.imagePrompt || 'AI Educational Diagram'}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setZoomedImage({
                                  url: msg.imageUrl!,
                                  caption: msg.imagePrompt || 'MDCAT Study Diagram',
                                  id: msg.id,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                              Zoom
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadStudyDiagramAsPng(
                                  msg.imageUrl!,
                                  `mdcat-blaze-diagram-${msg.id}`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download PNG
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.citations && msg.citations.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/80 space-y-1">
                        <p className="text-[11px] font-bold text-emerald-900">
                          Verified Grounding Sources
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.citations.map((c) => (
                            <a
                              key={c.url}
                              href={c.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50"
                            >
                              <span className="truncate max-w-[180px]">{c.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.role === 'assistant' && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 hover:text-emerald-800 font-semibold"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                        {!msg.imageUrl && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => {
                              const prevUser = messages[idx - 1];
                              const topicSource =
                                prevUser?.role === 'user'
                                  ? prevUser.text.replace(/^\[Study Diagram Request\]\s*/, '')
                                  : msg.text.slice(0, 200);
                              void sendDiagramPrompt(topicSource.slice(0, 300), messages);
                            }}
                            className="inline-flex items-center gap-1 hover:text-amber-800 font-semibold text-amber-700 disabled:opacity-40"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            Visualize
                          </button>
                        )}
                        {idx === messages.length - 1 && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={handleRegenerateLast}
                            className="inline-flex items-center gap-1 hover:text-emerald-800 font-semibold"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Regenerate
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                  {diagramMode
                    ? 'Generating high-yield MDCAT study diagram...'
                    : 'MDCAT Blaze AI is thinking...'}
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 border-t border-slate-200 bg-white flex items-end gap-2.5"
          >
            <textarea
              rows={2}
              maxLength={4000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt(input, messages);
                }
              }}
              placeholder={
                diagramMode
                  ? `Describe the ${subject} study image or diagram you want Gemini to create...`
                  : `Ask MDCAT Blaze AI (${subject} · ${mode}) or ask "draw a diagram of..."`
              }
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50 shrink-0 ${
                diagramMode
                  ? 'bg-amber-400 text-emerald-950 hover:bg-amber-300'
                  : 'bg-emerald-800 text-white hover:bg-emerald-900'
              }`}
            >
              {diagramMode ? (
                <ImageIcon className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Send className="w-4 h-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{diagramMode ? 'Generate' : 'Ask AI'}</span>
            </button>
          </form>
        </div>
      </div>

      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged Study Diagram"
        >
          <div
            className="w-full max-w-4xl rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {zoomedImage.caption}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void downloadStudyDiagramAsPng(
                      zoomedImage.url,
                      `mdcat-blaze-diagram-${zoomedImage.id}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PNG
                </button>
                <button
                  type="button"
                  onClick={() => setZoomedImage(null)}
                  aria-label="Close diagram preview"
                  className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[#FCFBF7] flex items-center justify-center">
              <img
                src={zoomedImage.url}
                alt={zoomedImage.caption}
                className="max-w-full max-h-[75vh] object-contain rounded-xl bg-white shadow-xs"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
