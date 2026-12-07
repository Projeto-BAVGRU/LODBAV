import React, { useState } from 'react';

interface PersonAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'full';
  shape?: 'circle' | 'square';
  className?: string;
}

const AVATAR_PALETTES = [
  'bg-emerald-800 text-emerald-50',
  'bg-teal-800 text-teal-50',
  'bg-slate-700 text-slate-50',
  'bg-cyan-800 text-cyan-50',
  'bg-emerald-700 text-white',
  'bg-zinc-700 text-zinc-50',
  'bg-amber-700 text-amber-50',
  'bg-sky-800 text-sky-50',
];

function getInitials(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function getPaletteIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_PALETTES.length;
}

const SIZE_CLASSES: Record<NonNullable<PersonAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-14 h-14 text-base',
  full: 'w-12 h-12 text-sm',
};

export const PersonAvatar: React.FC<PersonAvatarProps> = ({
  name,
  avatarUrl,
  size = 'sm',
  shape = 'square',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(avatarUrl && !imgFailed);
  const sizeClass = SIZE_CLASSES[size];
  const radiusClass = shape === 'square' ? 'rounded-none' : 'rounded-full';
  const imgBorderClass =
    shape === 'square' ? 'border-r border-slate-200/80' : 'border border-slate-200';

  if (showImage && avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} ${radiusClass} object-cover shrink-0 ${imgBorderClass} bg-slate-100 ${className}`}
      />
    );
  }

  const palette = AVATAR_PALETTES[getPaletteIndex(name || '?')];
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${palette} ${radiusClass} inline-flex items-center justify-center font-bold tracking-tight shrink-0 select-none ${className}`}
    >
      {getInitials(name)}
    </span>
  );
};
