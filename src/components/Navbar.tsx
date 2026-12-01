import { useState } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Brain,
  Crown,
  FileCheck2,
  Globe,
  GraduationCap,
  HelpCircle,
  Home,
  Languages,
  LogOut,
  Menu,
  Moon,
  Radio,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, type ThemeMode } from '../contexts/ThemeContext';
import type { AppView } from '../types/library';
import { BrandLogo } from './BrandMark';
import { NotificationBell } from './NotificationBell';
import { PWAInstallButton } from './PWAInstallButton';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenContact: () => void;
}

export function Navbar({ activeView, onNavigate, onOpenContact }: NavbarProps) {
  const { firebaseUser, profile, isAdmin, isOwner, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'study', label: 'Study', icon: BookOpenCheck },
  ];

  const handleLink = (view: AppView, sectionId?: string) => {
    setMobileOpen(false);
    onNavigate(view, sectionId);
  };

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    onNavigate('student');
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-emerald-950/10">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => handleLink('student')}
          className="flex items-center gap-2.5 sm:gap-3 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-lg"
        >
          <BrandLogo size="sm" />
          <span className="font-display text-sm sm:text-lg font-bold tracking-tight text-emerald-950 truncate whitespace-nowrap">
            Haseeb&apos;s Digital Library
          </span>
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => handleLink('student')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'student'
                ? 'border-emerald-700 text-emerald-950 font-semibold'
                : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleLink('library')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'library'
                ? 'border-emerald-700 text-emerald-950 font-semibold'
                : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
            }`}
          >
            Library
          </button>
          <button
            type="button"
            onClick={() => handleLink('practice')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'practice' || activeView === 'exams'
                ? 'border-emerald-700 text-emerald-950 font-semibold'
                : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
            }`}
          >
            Practice
          </button>
          <button
            type="button"
            onClick={() => handleLink('learning')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'learning'
                ? 'border-emerald-700 text-emerald-950 font-semibold'
                : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
            }`}
          >
            Learning
          </button>
          <button
            type="button"
            onClick={() => handleLink('community')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'community'
                ? 'border-emerald-700 text-emerald-950 font-semibold'
                : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
            }`}
          >
            Community
          </button>
          <button
            type="button"
            onClick={() => handleLink('merit-search')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeView === 'merit-search'
                ? 'border-emerald-700 text-emerald-950 font-semibold'
                : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
            }`}
          >
            Merit Search
          </button>
        </nav>

        {/* Zone 3: Primary action */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div
            role="group"
            aria-label="Reading theme switcher"
            className="hidden sm:inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  aria-pressed={active}
                  title={`Switch to ${opt.label} Mode`}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
          <NotificationBell />
          <PWAInstallButton variant="navbar" />

          {firebaseUser ? (
            <div className="hidden lg:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleLink('profile')}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors max-w-[165px] whitespace-nowrap shrink-0 ${
                  activeView === 'profile'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                title="Open Profile & Settings"
              >
                <User className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {profile?.fullName || firebaseUser.displayName || 'Student'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleLink('auth')}
              className="hidden sm:inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
            >
              <User className="w-4 h-4" aria-hidden="true" />
              Sign In
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-1.5 shadow-md max-h-[82vh] overflow-y-auto">
          <button
            type="button"
            onClick={() => handleLink('student')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'student'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Home className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Home Dashboard
          </button>
          <button
            type="button"
            onClick={() => handleLink('library')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'library'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <BookOpen className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Digital Library Catalog
          </button>
          <button
            type="button"
            onClick={() => handleLink('merit-search')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'merit-search'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <GraduationCap className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Smart Merit Search
          </button>
          <button
            type="button"
            onClick={() => handleLink('practice')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'practice' || activeView === 'exams'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Target className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Practice Drills &amp; Mock Exams
          </button>
          <button
            type="button"
            onClick={() => handleLink('learning')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'learning'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Brain className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Learning Centre (Flashcards, Mistakes, Doubts &amp; AI Plan)
          </button>
          <button
            type="button"
            onClick={() => handleLink('community')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'community'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Users className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Student Community &amp; Chat
          </button>
          <button
            type="button"
            onClick={() => handleLink('ai-tutor')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'ai-tutor'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-600" aria-hidden="true" />
            MDCAT Blaze AI Tutor
          </button>
          <button
            type="button"
            onClick={() => handleLink('spoken-english')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'spoken-english'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Languages className="w-4 h-4 text-teal-700" aria-hidden="true" />
            Gemini Spoken English Coach
          </button>
          <button
            type="button"
            onClick={() => handleLink('voice-lectures')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-semibold ${
              activeView === 'voice-lectures'
                ? 'bg-emerald-50 text-emerald-900'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Radio className="w-4 h-4 text-rose-600" aria-hidden="true" />
            Live Voice Lectures &amp; Calls
          </button>
          <button
            type="button"
            onClick={() => handleLink('browser')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-medium ${
              activeView === 'browser'
                ? 'bg-emerald-50 text-emerald-900 font-semibold'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <Globe className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Study Browser &amp; Portals
          </button>
          <button
            type="button"
            onClick={() => handleLink('exams')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-medium ${
              activeView === 'exams'
                ? 'bg-emerald-50 text-emerald-900 font-semibold'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <FileCheck2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Full-Length Exam Simulator
          </button>
          <button
            type="button"
            onClick={() => handleLink('profile')}
            className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-medium ${
              activeView === 'profile'
                ? 'bg-emerald-50 text-emerald-900 font-semibold'
                : 'text-slate-800 hover:bg-emerald-50'
            }`}
          >
            <User className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            My Profile, Certificates &amp; Settings
          </button>
          {(isOwner || isAdmin) && (
            <button
              type="button"
              onClick={() => handleLink('admin')}
              className={`w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-bold ${
                activeView === 'admin'
                  ? 'bg-amber-100 text-emerald-950'
                  : 'bg-amber-50 text-emerald-950 hover:bg-amber-100'
              }`}
            >
              {isOwner ? (
                <Crown className="w-4 h-4 text-amber-600" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              )}
              {isOwner ? 'Owner Console' : 'Admin Portal'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenContact();
            }}
            className="w-full min-h-[44px] flex items-center gap-2 px-3 rounded-xl text-left text-sm font-medium text-slate-800 hover:bg-emerald-50"
          >
            <HelpCircle className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            Help &amp; Support Center
          </button>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="px-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Display Theme
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {themeOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        active
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <PWAInstallButton
              variant="drawer"
              onAction={() => setMobileOpen(false)}
            />
            {firebaseUser ? (
              <div className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {profile?.fullName || firebaseUser.displayName || 'Student'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{firebaseUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleLink('auth')}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                <User className="w-4 h-4" />
                Sign In or Register
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
