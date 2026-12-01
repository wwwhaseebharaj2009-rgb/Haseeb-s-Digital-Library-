import { CheckCircle2, ShieldCheck, UserPlus, X } from 'lucide-react';
import { BrandLogo } from './BrandMark';

interface OfficialAdminFollowPopupProps {
  open: boolean;
  adminName: string;
  following: boolean;
  busy: boolean;
  onFollow: () => void;
  onDismiss: () => void;
}

export function OfficialAdminFollowPopup({
  open,
  adminName,
  following,
  busy,
  onFollow,
  onDismiss,
}: OfficialAdminFollowPopupProps) {
  if (!open || following) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-admin-follow-title"
    >
      <div className="bg-white rounded-3xl border border-emerald-900/15 max-w-md w-full overflow-hidden shadow-2xl">
        <div className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 px-6 py-5 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" />
            <div>
              <p className="text-[11px] font-bold tracking-wider text-amber-300 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                MDCAT BLAZE OFFICIAL ADMIN
              </p>
              <h2 id="official-admin-follow-title" className="font-display text-lg font-extrabold">
                Stay Connected with MDCAT Blaze!
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Maybe later"
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">
            Follow <strong>{adminName}</strong> inside the student community to see official exam alerts,
            24-hour study updates, past paper drops, and instant guidance.
          </p>

          <ul className="space-y-2 text-xs text-slate-600">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Priority study room updates &amp; MDCAT syllabus notices</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>View official 24-hour status updates once connected</span>
            </li>
          </ul>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onFollow}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              {busy ? 'Following...' : 'Follow Admin'}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Maybe Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
