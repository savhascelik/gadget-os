import React, { useEffect, useState } from 'react';
import { resolveMediaPreviewUrl } from '../api/storeMediaClient';
import { GadgetIcon } from '../desktop/GadgetIcon';

export type AppSquircleSize = 'sm' | 'md' | 'lg' | 'xl';

export interface EditorialAppPalette {
  id: string;
  label: string;
  from: string;
  to: string;
  accent: string;
  backdropStart: string;
  backdropEnd: string;
}

export const EDITORIAL_APP_PALETTES: readonly EditorialAppPalette[] = [
  { id: 'forest-emerald', label: 'Forest Emerald', from: '#065F46', to: '#059669', accent: '#34D399', backdropStart: '#071F18', backdropEnd: '#0E382C' },
  { id: 'deep-cobalt', label: 'Deep Cobalt', from: '#1E40AF', to: '#2563EB', accent: '#60A5FA', backdropStart: '#0B1933', backdropEnd: '#152F61' },
  { id: 'warm-terracotta', label: 'Warm Terracotta', from: '#9A3412', to: '#EA580C', accent: '#FB923C', backdropStart: '#261109', backdropEnd: '#471F10' },
  { id: 'mineral-teal', label: 'Mineral Teal', from: '#115E59', to: '#0D9488', accent: '#2DD4BF', backdropStart: '#072022', backdropEnd: '#0F3B3E' },
  { id: 'editorial-graphite', label: 'Editorial Graphite', from: '#1E293B', to: '#334155', accent: '#94A3B8', backdropStart: '#0E141D', backdropEnd: '#1C2636' },
  { id: 'amber-ochre', label: 'Amber Ochre', from: '#92400E', to: '#D97706', accent: '#FBBF24', backdropStart: '#241506', backdropEnd: '#45280B' },
  { id: 'crimson-garnet', label: 'Crimson Garnet', from: '#9F1239', to: '#E11D48', accent: '#FB7185', backdropStart: '#280A14', backdropEnd: '#4A1224' },
  { id: 'slate-indigo', label: 'Slate Indigo', from: '#312E81', to: '#4338CA', accent: '#818CF8', backdropStart: '#121130', backdropEnd: '#222059' },
  { id: 'olive-sage', label: 'Olive Sage', from: '#3F6212', to: '#65A30D', accent: '#A3E635', backdropStart: '#141F08', backdropEnd: '#263B0F' },
  { id: 'ocean-cerulean', label: 'Ocean Cerulean', from: '#075985', to: '#0284C7', accent: '#38BDF8', backdropStart: '#071C2B', backdropEnd: '#0D3552' },
  { id: 'bronze-espresso', label: 'Bronze Espresso', from: '#78350F', to: '#B45309', accent: '#F59E0B', backdropStart: '#1F1209', backdropEnd: '#3B2211' },
  { id: 'burgundy-ink', label: 'Burgundy Ink', from: '#881337', to: '#BE123C', accent: '#FDA4AF', backdropStart: '#230912', backdropEnd: '#401021' },
] as const;

export function getEditorialAppPalette(slug: string): EditorialAppPalette {
  const normalized = (slug || 'app').trim().toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return EDITORIAL_APP_PALETTES[(h >>> 0) % EDITORIAL_APP_PALETTES.length];
}

const SIZE_MAP: Record<AppSquircleSize, { boxCls: string; glyphSize: number }> = {
  sm: { boxCls: 'h-11 w-11', glyphSize: 20 },
  md: { boxCls: 'h-16 w-16', glyphSize: 28 },
  lg: { boxCls: 'h-[84px] w-[84px]', glyphSize: 36 },
  xl: { boxCls: 'h-24 w-24', glyphSize: 40 },
};

export interface AppSquircleIconProps {
  slug: string;
  iconName: string;
  iconUrl?: string | null;
  size?: AppSquircleSize;
  className?: string;
  alt?: string;
}

export const AppSquircleIcon: React.FC<AppSquircleIconProps> = ({
  slug,
  iconName,
  iconUrl,
  size = 'md',
  className,
  alt = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [iconUrl]);

  const showUploadedImg =
    Boolean(iconUrl) &&
    !imgFailed &&
    (iconUrl!.includes('/media/') || iconUrl!.startsWith('data:image/'));

  const palette = getEditorialAppPalette(slug);
  const { boxCls, glyphSize } = SIZE_MAP[size];

  return (
    <span
      data-testid={`app-squircle-${slug}`}
      data-palette={palette.id}
      style={
        showUploadedImg
          ? undefined
          : { backgroundImage: `linear-gradient(155deg, ${palette.from} 0%, ${palette.to} 100%)` }
      }
      className={`inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-[22%] shadow-[inset_0_1px_1px_rgba(255,255,255,0.26),0_4px_12px_rgba(15,23,42,0.08)] ${boxCls} ${className ?? ''}`.trim()}
    >
      {showUploadedImg ? (
        <img
          src={resolveMediaPreviewUrl(iconUrl!)}
          alt={alt}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <GadgetIcon
          name={iconName}
          size={glyphSize}
          strokeWidth={1.65}
          className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.18)]"
        />
      )}
    </span>
  );
};
