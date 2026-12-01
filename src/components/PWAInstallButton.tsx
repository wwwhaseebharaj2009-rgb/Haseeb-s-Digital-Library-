import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useToast } from '../contexts/ToastContext';
import { BrandLogo } from './BrandMark';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'drawer' | 'footer';
  onAction?: () => void;
}

export function PWAInstallButton({
  variant = 'navbar',
  onAction,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const { showToast } = useToast();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        showToast(
          'Added to Home Screen',
          'success',
          "Haseeb's Digital Library is now installed on your device."
        );
        onAction?.();
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'drawer'
      ? 'w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors'
      : variant === 'footer'
      ? 'min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-900/70 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0'
      : 'min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0';

  const label =
    variant === 'navbar'
      ? 'Install App'
      : 'Add to Home Screen';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install or add Haseeb's Digital Library to your home screen"
        className={buttonClass}
      >
        {isInstallable ? (
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        {variant === 'navbar' ? (
          <>
            <span className="hidden sm:inline">Install App</span>
            <span className="sm:hidden">Install</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="relative w-full max-w-md rounded-3xl border border-emerald-200 bg-white p-6 sm:p-7 shadow-2xl space-y-5 text-left">
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="Close install instructions"
              className="absolute top-4 right-4 w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3.5 pr-8">
              <BrandLogo size="md" />
              <div>
                <p className="text-xs font-semibold tracking-wider text-emerald-700">
                  MDCAT BLAZE · SHORTCUT
                </p>
                <h2
                  id="pwa-install-guide-title"
                  className="font-display text-xl font-bold text-slate-900"
                >
                  Add to Home Screen
                </h2>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Install <strong>Haseeb&apos;s Digital Library</strong> on your phone or computer for
              instant full-screen access right from your home screen.
            </p>

            {isIOS ? (
              <ol className="space-y-3 rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 text-sm text-slate-800">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">1.</span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-950">
                      <Share className="w-3.5 h-3.5" aria-hidden="true" /> Share
                    </span>{' '}
                    button in your Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">2.</span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">3.</span>
                  <span>
                    Tap <strong>Add</strong> in the top-right corner.
                  </span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="space-y-3 rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 text-sm text-slate-800">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">1.</span>
                  <span>
                    Open this page directly in <strong>Chrome</strong> (or Samsung Internet).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">2.</span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-950">
                      <MoreVertical className="w-3.5 h-3.5" aria-hidden="true" /> Menu
                    </span>{' '}
                    icon in the top-right corner of the browser.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">3.</span>
                  <span>
                    Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 text-sm text-slate-800">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">1.</span>
                  <span>
                    Open the site in <strong>Chrome</strong> or <strong>Microsoft Edge</strong>{' '}
                    (outside embedded previews if applicable).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-emerald-800 shrink-0">2.</span>
                  <span>
                    Click the <strong>Install</strong> icon on the right side of the browser
                    address bar, or open the browser menu and choose{' '}
                    <strong>Install Haseeb&apos;s Digital Library</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => {
                setShowGuide(false);
                onAction?.();
              }}
              className="w-full min-h-[44px] rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
