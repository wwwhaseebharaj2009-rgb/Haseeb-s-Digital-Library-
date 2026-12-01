import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { BRAND_LOGO_PATH } from '../lib/validation';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
      ? 'w-16 h-16 sm:w-20 sm:h-20'
      : 'w-11 h-11';

  if (imgError) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-emerald-900 text-white flex items-center justify-center shrink-0 shadow-sm ${className}`}
        aria-label="MDCAT BLAZE"
      >
        <BookOpen className="w-1/2 h-1/2" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={BRAND_LOGO_PATH}
      alt="MDCAT BLAZE Logo"
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`${sizeClass} rounded-full object-cover shrink-0 bg-slate-950 shadow-sm ${className}`}
    />
  );
}
