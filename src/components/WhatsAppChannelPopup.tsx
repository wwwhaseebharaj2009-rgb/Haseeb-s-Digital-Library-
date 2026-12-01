import { useEffect } from 'react';
import { ExternalLink, MessageCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WHATSAPP_CHANNEL_URL } from '../lib/validation';
import { BrandLogo } from './BrandMark';

interface WhatsAppChannelPopupProps {
  open: boolean;
  onFollow: () => void;
  onClose: () => void;
}

export function WhatsAppChannelPopup({ open, onFollow, onClose }: WhatsAppChannelPopupProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="whatsapp-popup-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-3xl border border-emerald-200 bg-white p-6 sm:p-8 shadow-2xl overflow-hidden"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close WhatsApp announcement"
              className="absolute top-3.5 right-3.5 min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-3.5 mb-4 pr-10">
              <BrandLogo size="md" />
              <div>
                <p className="text-xs font-semibold tracking-wider text-emerald-700">
                  MDCAT BLAZE · OFFICIAL CHANNEL
                </p>
                <h2
                  id="whatsapp-popup-title"
                  className="font-display text-xl font-bold text-slate-900"
                >
                  Follow Our WhatsApp Channel
                </h2>
              </div>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 p-5 text-white space-y-2 mb-5">
              <div className="flex items-center gap-2 text-emerald-200 text-xs font-semibold">
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Daily Study Alerts &amp; Past Papers</span>
              </div>
              <p className="text-sm text-emerald-50/95 leading-relaxed">
                Get instant notifications whenever new MDCAT books, solved past papers,
                high-yield biology notes, and exam announcements are added to Haseeb&apos;s
                Digital Library.
              </p>
            </div>

            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onFollow}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Follow Channel</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
