import { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { recordShareAction } from '../lib/libraryService';
import {
  buildShareMessage,
  buildShareUrl,
  buildWhatsAppShareUrl,
  getNextShareBadgeProgress,
  SHARE_BADGE_TIERS,
} from '../lib/validation';
import type { BookResource, ShareChannel, ShareStat } from '../types/library';

export interface ShareTarget {
  mode: 'library' | 'book';
  book?: BookResource;
}

interface ShareModalProps {
  target: ShareTarget | null;
  myShareStat?: ShareStat;
  referralCount: number;
  whatsappShareIntro?: string;
  onClose: () => void;
}

export function ShareModal({
  target,
  myShareStat,
  referralCount,
  whatsappShareIntro,
  onClose,
}: ShareModalProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const [busyChannel, setBusyChannel] = useState<ShareChannel | null>(null);
  const [copied, setCopied] = useState(false);
  const [unlockedBanner, setUnlockedBanner] = useState<string | null>(null);

  useEffect(() => {
    setCopied(false);
    setUnlockedBanner(null);
    setBusyChannel(null);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target || !firebaseUser) return null;

  const studentName =
    profile?.fullName ||
    firebaseUser.displayName ||
    firebaseUser.email?.split('@')[0] ||
    'Student';

  const shareUrl = buildShareUrl(firebaseUser.uid, target.book?.id);
  const shareMessage = buildShareMessage(
    shareUrl,
    target.book?.title,
    target.book?.subject,
    whatsappShareIntro
  );
  const whatsappUrl = buildWhatsAppShareUrl(shareMessage);
  const supportsNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const shareCount = myShareStat?.shareCount ?? 0;
  const progress = getNextShareBadgeProgress(shareCount);

  const commitShareRecord = async (channel: ShareChannel) => {
    setBusyChannel(channel);
    try {
      const result = await recordShareAction({
        userId: firebaseUser.uid,
        userName: studentName,
        channel,
        targetType: target.mode,
        targetId: target.book?.id || 'library_portal',
        targetTitle: target.book?.title || "Haseeb's Digital Library",
      });

      if (result.unlockedNewBadge) {
        setUnlockedBanner(result.badge);
        showToast(
          `Badge unlocked: ${result.badge}`,
          'success',
          `You have reached ${result.shareCount} verified ${
            result.shareCount === 1 ? 'share' : 'shares'
          }!`
        );
      } else if (result.deduplicated) {
        showToast(
          channel === 'copy' ? 'Link copied' : 'Shared successfully',
          'info',
          'Badge credit for this resource and channel was already counted in this session.'
        );
      } else {
        showToast(
          'Share recorded (+1)',
          'success',
          `Total verified shares: ${result.shareCount}`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to record share credit.';
      showToast('Share tracking issue', 'error', msg);
    } finally {
      setBusyChannel(null);
    }
  };

  const handleCopyLink = async () => {
    if (busyChannel) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = shareUrl;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
      await commitShareRecord('copy');
    } catch {
      showToast('Copy failed', 'error', 'Please select and copy the link manually.');
    }
  };

  const handleNativeShare = async () => {
    if (busyChannel || !supportsNativeShare) return;
    try {
      await navigator.share({
        title: target.book
          ? `${target.book.title} — Haseeb's Digital Library`
          : "Haseeb's Digital Library · MDCAT BLAZE",
        text: target.book
          ? `Read "${target.book.title}" on Haseeb's Digital Library (MDCAT BLAZE)`
          : "Join me on Haseeb's Digital Library (MDCAT BLAZE) for free MDCAT books & past papers!",
        url: shareUrl,
      });
      await commitShareRecord('native');
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      showToast('Share canceled', 'info', 'Use WhatsApp or Copy Link below instead.');
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 6 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-lg rounded-3xl border border-emerald-200 bg-white p-6 sm:p-7 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="absolute top-4 right-4 w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Header */}
          <div className="pr-10 space-y-1">
            <p className="text-xs font-semibold tracking-wider text-emerald-700">
              SHARE &amp; EARN AMBASSADOR BADGES
            </p>
            <h2
              id="share-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {target.book ? `Share "${target.book.title}"` : "Invite Friends to Haseeb's Library"}
            </h2>
            <p className="text-sm text-slate-600">
              {target.book
                ? 'Send this study resource directly to classmates. Each unique share counts toward your Ambassador Badge.'
                : 'Share your personal library invite link with MDCAT peers to unlock Ambassador Badges.'}
            </p>
          </div>

          {/* Unlocked celebration banner */}
          {unlockedBanner && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-emerald-800">
                  New Ambassador Badge Unlocked
                </p>
                <p className="font-display text-base font-bold text-emerald-950">
                  {unlockedBanner}
                </p>
              </div>
            </div>
          )}

          {/* Share Badge Status Bar */}
          <div className="rounded-2xl border border-slate-200 bg-[#F6FAF8] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 font-medium">Current Share Badge</p>
                  <p className="font-display text-base font-bold text-slate-900 truncate">
                    {progress.currentBadge}
                  </p>
                </div>
              </div>
              <div className="text-right font-mono-tabular shrink-0">
                <p className="text-sm font-bold text-emerald-900">
                  {shareCount} {shareCount === 1 ? 'share' : 'shares'}
                </p>
                <p className="text-xs text-slate-500">
                  {referralCount} {referralCount === 1 ? 'friend' : 'friends'} joined
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-600 flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
              {progress.nextBadge ? (
                <span>
                  <strong className="text-emerald-900 font-mono-tabular">
                    {progress.remaining}
                  </strong>{' '}
                  more {progress.remaining === 1 ? 'share' : 'shares'} to unlock{' '}
                  <strong className="text-slate-900">{progress.nextBadge}</strong>
                </span>
              ) : (
                <span className="font-semibold text-emerald-800">
                  Maximum Ambassador tier achieved
                </span>
              )}
            </div>
          </div>

          {/* Copyable Personal Link */}
          <div className="space-y-1.5">
            <label
              htmlFor="personal-share-link"
              className="block text-xs font-semibold text-slate-700"
            >
              Your Personal Referral Link
            </label>
            <div className="flex items-center gap-2">
              <input
                id="personal-share-link"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 font-mono-tabular focus:outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                disabled={busyChannel !== null}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 hover:border-emerald-500 disabled:opacity-60 transition-colors shrink-0"
              >
                {busyChannel === 'copy' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : copied ? (
                  <Check className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Built-In Share Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void commitShareRecord('whatsapp')}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Share via WhatsApp</span>
            </a>

            {supportsNativeShare ? (
              <button
                type="button"
                onClick={handleNativeShare}
                disabled={busyChannel !== null}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-60 transition-colors"
              >
                {busyChannel === 'native' ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>More Share Apps</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCopyLink}
                disabled={busyChannel !== null}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-60 transition-colors"
              >
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Copy &amp; Earn Credit</span>
              </button>
            )}
          </div>

          {/* Compact Share Badge Tiers Reference */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            {[...SHARE_BADGE_TIERS].reverse().map((tier) => {
              const earned = shareCount >= tier.minCount;
              return (
                <div
                  key={tier.name}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    earned
                      ? tier.toneClass
                      : 'border-slate-200 bg-slate-50/70 text-slate-500'
                  }`}
                >
                  <p className="font-bold truncate">{tier.name}</p>
                  <p className="mt-0.5 opacity-85">{tier.subtitle}</p>
                </div>
              );
            })}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
