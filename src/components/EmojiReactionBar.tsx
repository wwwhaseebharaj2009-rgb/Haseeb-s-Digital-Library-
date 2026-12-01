import { useEffect, useRef, useState } from 'react';
import { SmilePlus } from 'lucide-react';
import type { EmojiReaction, ReactionMap } from '../types/library';

export const ALLOWED_REACTION_EMOJIS: EmojiReaction[] = [
  '👍',
  '❤️',
  '😂',
  '😮',
  '😢',
  '🙏',
  '🔥',
  '👏',
];

interface EmojiReactionBarProps {
  reactions?: ReactionMap;
  currentUserId: string;
  onToggleEmoji: (emoji: EmojiReaction) => Promise<void> | void;
  inverted?: boolean;
  align?: 'left' | 'right';
}

export function EmojiReactionBar({
  reactions,
  currentUserId,
  onToggleEmoji,
  inverted = false,
  align = 'left',
}: EmojiReactionBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [pickerOpen]);

  const myEmoji = reactions?.[currentUserId] || '';

  const groupedCounts = ALLOWED_REACTION_EMOJIS.map((emoji) => {
    const count = reactions
      ? Object.values(reactions).filter((val) => val === emoji).length
      : 0;
    return { emoji, count };
  }).filter((item) => item.count > 0);

  const handleSelect = async (emoji: EmojiReaction) => {
    if (busy) return;
    setPickerOpen(false);
    setBusy(true);
    try {
      await onToggleEmoji(emoji);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-wrap items-center gap-1 pt-1 ${
        align === 'right' ? 'justify-end' : 'justify-start'
      }`}
    >
      {groupedCounts.map(({ emoji, count }) => {
        const isMine = myEmoji === emoji;
        return (
          <button
            key={emoji}
            type="button"
            disabled={busy}
            onClick={() => void handleSelect(emoji)}
            aria-label={`React with ${emoji} (${count})`}
            aria-pressed={isMine}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
              inverted
                ? isMine
                  ? 'bg-white text-emerald-950 shadow-2xs'
                  : 'bg-emerald-900/70 text-emerald-100 hover:bg-emerald-900 border border-emerald-600/50'
                : isMine
                ? 'bg-emerald-100 text-emerald-950 border border-emerald-400'
                : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-emerald-50'
            }`}
          >
            <span className="leading-none text-xs">{emoji}</span>
            <span className="font-mono-tabular leading-none">{count}</span>
          </button>
        );
      })}

      <button
        type="button"
        disabled={busy}
        onClick={() => setPickerOpen((prev) => !prev)}
        aria-label="Add emoji reaction"
        aria-expanded={pickerOpen}
        title="React with emoji"
        className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-xs transition-colors disabled:opacity-60 ${
          inverted
            ? 'text-emerald-100/80 hover:text-white hover:bg-emerald-700/60'
            : 'text-slate-400 hover:text-emerald-800 hover:bg-slate-100'
        }`}
      >
        <SmilePlus className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {pickerOpen && (
        <div
          role="menu"
          aria-label="Choose emoji reaction"
          className={`absolute bottom-full mb-1.5 z-30 flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {ALLOWED_REACTION_EMOJIS.map((emoji) => {
            const active = myEmoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                onClick={() => void handleSelect(emoji)}
                aria-label={`React ${emoji}`}
                className={`w-8 h-8 rounded-xl flex items-center justify-center text-base transition-transform hover:scale-115 ${
                  active ? 'bg-emerald-100 ring-1 ring-emerald-500' : 'hover:bg-slate-100'
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
