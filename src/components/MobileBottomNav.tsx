import {
  BookOpen,
  Home,
  MessageCircle,
  Target,
  User,
} from 'lucide-react';
import type { AppView } from '../types/library';

interface MobileBottomNavProps {
  activeView: AppView;
  onSelectHome: () => void;
  onSelectLibrary: () => void;
  onSelectPractice: () => void;
  onSelectChat: () => void;
  onSelectProfile: () => void;
}

export function MobileBottomNav({
  activeView,
  onSelectHome,
  onSelectLibrary,
  onSelectPractice,
  onSelectChat,
  onSelectProfile,
}: MobileBottomNavProps) {
  const items = [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      active: activeView === 'student',
      onClick: onSelectHome,
    },
    {
      id: 'library',
      label: 'Library',
      icon: BookOpen,
      active: activeView === 'library',
      onClick: onSelectLibrary,
    },
    {
      id: 'practice',
      label: 'Practice',
      icon: Target,
      active: activeView === 'practice' || activeView === 'exams',
      onClick: onSelectPractice,
    },
    {
      id: 'chat',
      label: 'Chat',
      icon: MessageCircle,
      active: activeView === 'community',
      onClick: onSelectChat,
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: User,
      active: activeView === 'profile' || activeView === 'admin',
      onClick: onSelectProfile,
    },
  ];

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-emerald-950/15 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(6,78,59,0.08)]"
    >
      <div className="grid grid-cols-5 h-16">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                item.active
                  ? 'text-emerald-950 bg-emerald-50/80'
                  : 'text-slate-600 hover:text-emerald-800'
              }`}
            >
              <Icon
                className={`w-5 h-5 ${
                  item.active ? 'text-emerald-800' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span className="truncate max-w-full px-1 whitespace-nowrap">
                {item.label}
              </span>
              {item.active && (
                <span className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-emerald-800" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
