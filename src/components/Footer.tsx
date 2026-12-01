import { Mail, BookOpen, Crown, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppView } from '../types/library';
import { BrandLogo } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenContact: () => void;
}

export function Footer({ onNavigate, onOpenContact }: FooterProps) {
  const { isAdmin, isOwner } = useAuth();

  return (
    <footer className="bg-emerald-950 text-emerald-50 border-t border-emerald-900/60 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 pb-10 border-b border-emerald-800/60">
          {/* Brand Column */}
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <BrandLogo size="md" />
              <div>
                <p className="font-display text-lg font-bold text-white tracking-tight">
                  Haseeb&apos;s Digital Library
                </p>
                <p className="text-xs font-semibold tracking-wider text-emerald-300">
                  MDCAT BLAZE · Ignite Your Potential
                </p>
              </div>
            </div>
            <p className="text-sm text-emerald-100/80 leading-relaxed max-w-sm">
              A centralized academic portal providing verified MDCAT study books, past papers,
              structured notes, and essential institutional announcements.
            </p>
          </div>

          {/* Portal Links */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Portal Navigation</h2>
            <ul className="space-y-2 text-sm text-emerald-100/80">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('library', 'catalog-section')}
                  className="hover:text-white transition-colors inline-flex items-center gap-2"
                >
                  <BookOpen className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  Student Library Portal
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('library', 'categories-section')}
                  className="hover:text-white transition-colors"
                >
                  Browse Categories
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('videos')}
                  className="hover:text-white transition-colors"
                >
                  Video Lectures &amp; Updates
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="hover:text-white transition-colors"
                >
                  MDCAT Mock Exams &amp; /180 Predictor
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('merit-search')}
                  className="hover:text-white transition-colors"
                >
                  Smart Merit Search
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('community')}
                  className="hover:text-white transition-colors"
                >
                  Student Community &amp; Chat
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('announcements')}
                  className="hover:text-white transition-colors"
                >
                  Academic Announcements
                </button>
              </li>
              {(isOwner || isAdmin) && (
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="hover:text-white transition-colors inline-flex items-center gap-2 font-semibold text-amber-300"
                  >
                    {isOwner ? (
                      <Crown className="w-4 h-4 text-amber-400" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    )}
                    {isOwner ? 'Owner Portal' : 'Admin Portal'}
                  </button>
                </li>
              )}
            </ul>
          </div>

          {/* Support & Setup */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Support & Administration</h2>
            <p className="text-sm text-emerald-100/80 leading-relaxed">
              Need help accessing resources or requesting specific study materials?
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenContact}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 transition-colors"
              >
                <Mail className="w-4 h-4" aria-hidden="true" />
                Contact Admin
              </button>
              <PWAInstallButton variant="footer" />
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-emerald-200/80">
          <p>
            Haseeb&apos;s Digital Library · MDCAT BLAZE · Ignite Your Potential
          </p>
          <p className="font-semibold text-white">Created by Muhammad Haseeb</p>
        </div>
      </div>
    </footer>
  );
}
