import { useState } from 'react';
import {
  Atom,
  Award,
  BookOpen,
  Brain,
  Compass,
  Dna,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  Microscope,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { COMMUNITY_AVATAR_COLORS } from '../lib/validation';
import type { AvatarType } from '../types/library';

interface CommunityAvatarProps {
  name: string;
  avatarType?: AvatarType;
  avatarIcon?: string;
  avatarColor?: string;
  avatarUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  presenceState?: 'online' | 'offline' | null;
}

const SIZE_CLASSES: Record<NonNullable<CommunityAvatarProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

const ICON_SIZE_CLASSES: Record<NonNullable<CommunityAvatarProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-7 h-7',
  xl: 'w-9 h-9',
};

const DOT_SIZE_CLASSES: Record<NonNullable<CommunityAvatarProps['size']>, string> = {
  xs: 'w-2 h-2 -bottom-0.5 -right-0.5',
  sm: 'w-2.5 h-2.5 -bottom-0.5 -right-0.5',
  md: 'w-3 h-3 -bottom-0.5 -right-0.5',
  lg: 'w-3.5 h-3.5 -bottom-0.5 -right-0.5',
  xl: 'w-4 h-4 bottom-0 right-0',
};

export function renderAvatarIconComponent(iconId: string | undefined, className: string) {
  switch (iconId) {
    case 'microscope':
      return <Microscope className={className} aria-hidden="true" />;
    case 'dna':
      return <Dna className={className} aria-hidden="true" />;
    case 'brain':
      return <Brain className={className} aria-hidden="true" />;
    case 'heart':
      return <HeartPulse className={className} aria-hidden="true" />;
    case 'flask':
      return <FlaskConical className={className} aria-hidden="true" />;
    case 'book':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'atom':
      return <Atom className={className} aria-hidden="true" />;
    case 'graduation':
      return <GraduationCap className={className} aria-hidden="true" />;
    case 'award':
      return <Award className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} aria-hidden="true" />;
    case 'stethoscope':
    default:
      return <Stethoscope className={className} aria-hidden="true" />;
  }
}

export function CommunityAvatar({
  name,
  avatarType = 'icon',
  avatarIcon = 'stethoscope',
  avatarColor = 'emerald',
  avatarUrl = '',
  size = 'md',
  presenceState = null,
}: CommunityAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const colorObj =
    COMMUNITY_AVATAR_COLORS.find((c) => c.id === avatarColor) || COMMUNITY_AVATAR_COLORS[0];

  const showPhoto = avatarType === 'photo' && Boolean(avatarUrl) && !imgFailed;

  const statusDot = presenceState ? (
    <span
      title={presenceState === 'online' ? 'Online now' : 'Offline'}
      aria-label={presenceState === 'online' ? 'Online' : 'Offline'}
      className={`absolute ${DOT_SIZE_CLASSES[size]} rounded-full ring-2 ring-white ${
        presenceState === 'online' ? 'bg-emerald-500' : 'bg-slate-300'
      }`}
    />
  ) : null;

  if (showPhoto) {
    return (
      <div className="relative inline-flex shrink-0" title={name}>
        <div
          className={`${SIZE_CLASSES[size]} rounded-2xl overflow-hidden border border-emerald-950/10 bg-emerald-50`}
        >
          <img
            src={avatarUrl}
            alt={name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
        {statusDot}
      </div>
    );
  }

  return (
    <div className="relative inline-flex shrink-0" title={name}>
      <div
        className={`${SIZE_CLASSES[size]} ${colorObj.bgClass} rounded-2xl flex items-center justify-center shadow-xs ring-1 ring-black/5`}
      >
        {renderAvatarIconComponent(avatarIcon, ICON_SIZE_CLASSES[size])}
      </div>
      {statusDot}
    </div>
  );
}
