import React, { useState } from 'react';
import { Check, Image as ImageIcon, Palette, RotateCcw, Upload, X } from 'lucide-react';
import { compressCommunityImageToDataUrl } from '../lib/coverUtils';
import { validateCommunityMediaFile } from '../lib/validation';
import { useToast } from '../contexts/ToastContext';

export interface ChatWallpaperConfig {
  presetId: string;
  customImageUrl?: string;
  tint?: 'light' | 'dark';
}

export interface ChatWallpaperPreset {
  id: string;
  label: string;
  subtitle: string;
  tint: 'light' | 'dark';
  style: React.CSSProperties;
}

export const CHAT_WALLPAPER_PRESETS: ChatWallpaperPreset[] = [
  {
    id: 'blaze-mint',
    label: 'Blaze Mint',
    subtitle: 'Clean library default',
    tint: 'light',
    style: { backgroundColor: '#F6FAF8' },
  },
  {
    id: 'emerald-sanctuary',
    label: 'Emerald Sanctuary',
    subtitle: 'Soft emerald & gold',
    tint: 'light',
    style: {
      backgroundImage: 'linear-gradient(155deg, #ecfdf5 0%, #d1fae5 52%, #fef3c7 100%)',
    },
  },
  {
    id: 'royal-gold',
    label: 'Royal Gold',
    subtitle: 'Warm study parchment',
    tint: 'light',
    style: {
      backgroundImage: 'linear-gradient(155deg, #fffbeb 0%, #fef3c7 48%, #f8fafc 100%)',
    },
  },
  {
    id: 'clinical-sky',
    label: 'Clinical Sky',
    subtitle: 'Calm medical blue',
    tint: 'light',
    style: {
      backgroundImage: 'linear-gradient(155deg, #f0f9ff 0%, #e0f2fe 50%, #ecfdf5 100%)',
    },
  },
  {
    id: 'ivory-grid',
    label: 'Ivory Notebook',
    subtitle: 'Subtle study dot grid',
    tint: 'light',
    style: {
      backgroundColor: '#FAFAF7',
      backgroundImage: 'radial-gradient(rgba(6, 78, 59, 0.14) 1px, transparent 1px)',
      backgroundSize: '18px 18px',
    },
  },
  {
    id: 'midnight-study',
    label: 'Midnight Study',
    subtitle: 'Deep emerald focus',
    tint: 'dark',
    style: {
      backgroundImage: 'linear-gradient(155deg, #022c22 0%, #064e3b 55%, #0f172a 100%)',
    },
  },
];

export const DEFAULT_CHAT_WALLPAPER: ChatWallpaperConfig = {
  presetId: 'blaze-mint',
  tint: 'light',
};

export function getChatWallpaperStorageKey(uid: string, threadId: string): string {
  return `mdcat_chat_wallpaper_${uid}_${threadId}`;
}

export function loadChatWallpaper(uid: string, threadId: string): ChatWallpaperConfig {
  if (!uid || !threadId || typeof window === 'undefined') {
    return { ...DEFAULT_CHAT_WALLPAPER };
  }
  try {
    const raw = window.localStorage.getItem(getChatWallpaperStorageKey(uid, threadId));
    if (!raw) return { ...DEFAULT_CHAT_WALLPAPER };
    const parsed = JSON.parse(raw) as Partial<ChatWallpaperConfig>;
    if (!parsed || typeof parsed.presetId !== 'string') {
      return { ...DEFAULT_CHAT_WALLPAPER };
    }
    return {
      presetId: parsed.presetId,
      customImageUrl:
        typeof parsed.customImageUrl === 'string' && parsed.customImageUrl.startsWith('data:image/')
          ? parsed.customImageUrl
          : undefined,
      tint: parsed.tint === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return { ...DEFAULT_CHAT_WALLPAPER };
  }
}

export function saveChatWallpaper(
  uid: string,
  threadId: string,
  config: ChatWallpaperConfig
): boolean {
  if (!uid || !threadId || typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(getChatWallpaperStorageKey(uid, threadId), JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function getChatWallpaperSurfaceStyle(config: ChatWallpaperConfig): {
  containerStyle: React.CSSProperties;
  isDark: boolean;
  hasCustomImage: boolean;
} {
  if (config.presetId === 'custom' && config.customImageUrl) {
    return {
      containerStyle: {
        backgroundImage: `linear-gradient(rgba(2, 44, 34, 0.32), rgba(2, 44, 34, 0.32)), url("${config.customImageUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
      isDark: true,
      hasCustomImage: true,
    };
  }

  const preset =
    CHAT_WALLPAPER_PRESETS.find((p) => p.id === config.presetId) ||
    CHAT_WALLPAPER_PRESETS[0];

  return {
    containerStyle: preset.style,
    isDark: preset.tint === 'dark',
    hasCustomImage: false,
  };
}

interface ChatWallpaperModalProps {
  open: boolean;
  chatTitle: string;
  currentConfig: ChatWallpaperConfig;
  onSelect: (config: ChatWallpaperConfig) => void;
  onClose: () => void;
}

export function ChatWallpaperModal({
  open,
  chatTitle,
  currentConfig,
  onSelect,
  onClose,
}: ChatWallpaperModalProps) {
  const { showToast } = useToast();
  const [compressing, setCompressing] = useState(false);

  if (!open) return null;

  const handleUploadCustomPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const { validKind, error } = validateCommunityMediaFile(file, 'image');
    if (validKind !== 'image' || error) {
      showToast('Invalid wallpaper image', 'error', error || 'Choose a JPG, PNG, or WebP photo.');
      return;
    }

    setCompressing(true);
    try {
      const dataUrl = await compressCommunityImageToDataUrl(file, 960, 145000);
      onSelect({
        presetId: 'custom',
        customImageUrl: dataUrl,
        tint: 'dark',
      });
      showToast('Chat wallpaper updated', 'success');
      onClose();
    } catch (err) {
      showToast(
        'Could not set wallpaper',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setCompressing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-wallpaper-title"
    >
      <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 id="chat-wallpaper-title" className="font-display text-base font-bold truncate">
                Chat Background
              </h3>
              <p className="text-xs text-emerald-200/85 truncate">
                Custom wallpaper for {chatTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallpaper picker"
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Curated Study Wallpapers
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {CHAT_WALLPAPER_PRESETS.map((preset) => {
                const selected = currentConfig.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelect({ presetId: preset.id, tint: preset.tint });
                      showToast(`Background set to ${preset.label}`, 'success');
                      onClose();
                    }}
                    className={`group rounded-2xl border p-2 text-left transition-all ${
                      selected
                        ? 'border-emerald-700 ring-2 ring-emerald-600/30 bg-emerald-50/40'
                        : 'border-slate-200 hover:border-emerald-400 bg-white'
                    }`}
                  >
                    <div
                      className="h-16 w-full rounded-xl border border-black/10 relative flex items-center justify-center overflow-hidden"
                      style={preset.style}
                    >
                      {selected && (
                        <span className="w-6 h-6 rounded-full bg-emerald-700 text-white flex items-center justify-center shadow-sm">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-slate-900 truncate">
                      {preset.label}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">{preset.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Custom Photo Background
            </p>

            {currentConfig.presetId === 'custom' && currentConfig.customImageUrl && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50/40 p-2 flex items-center gap-3">
                <img
                  src={currentConfig.customImageUrl}
                  alt="Current custom wallpaper"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900">Custom Photo Active</p>
                  <p className="text-[11px] text-slate-500">Saved privately on this device</p>
                </div>
              </div>
            )}

            <label className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/60 px-4 py-2.5 text-xs font-bold text-emerald-950 hover:bg-emerald-100/70 cursor-pointer transition-colors">
              {compressing ? (
                <>
                  <Upload className="w-4 h-4 animate-pulse" />
                  Preparing Background...
                </>
              ) : (
                <>
                  <ImageIcon className="w-4 h-4 text-emerald-700" />
                  Choose Photo from Gallery
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadCustomPhoto}
                disabled={compressing}
                className="sr-only"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onSelect({ ...DEFAULT_CHAT_WALLPAPER });
                showToast('Reset to default background', 'info');
                onClose();
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
