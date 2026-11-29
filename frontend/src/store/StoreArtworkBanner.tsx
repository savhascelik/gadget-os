import React, { useEffect, useState } from 'react';
import { resolveMediaPreviewUrl } from '../api/storeMediaClient';
import type { StoreCategory, StoreListingSummary } from '../api/types';
import { getEditorialAppPalette } from './AppSquircleIcon';

export interface StoreArtworkBannerProps {
  listing: Pick<StoreListingSummary, 'storeSlug' | 'title' | 'category' | 'screenshotUrls'>;
  className?: string;
}

function renderCategoryComposition(category: StoreCategory, accent: string, deepTone: string) {
  switch (category) {
    case 'vision_ocr':
      return (
        <g>
          <rect x="44" y="48" width="184" height="174" rx="12" fill="#131924" stroke="#263144" />
          <rect
            x="64"
            y="72"
            width="144"
            height="96"
            rx="6"
            fill={deepTone}
            fillOpacity="0.24"
            stroke={accent}
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
          <path d="M64 84V72H76M196 72H208V84M64 156V168H76M196 168H208V156" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
          <rect x="80" y="92" width="84" height="7" rx="3.5" fill="#E2E8F0" fillOpacity="0.85" />
          <rect x="80" y="108" width="110" height="6" rx="3" fill="#94A3B8" fillOpacity="0.55" />
          <rect x="80" y="122" width="96" height="6" rx="3" fill="#94A3B8" fillOpacity="0.45" />
          <rect x="248" y="48" width="188" height="174" rx="12" fill="#131924" stroke="#263144" />
          {[76, 114, 152, 190].map((y, idx) => (
            <g key={y}>
              <rect x="266" y={y} width="64" height="8" rx="4" fill="#94A3B8" fillOpacity="0.5" />
              <rect x="346" y={y} width={idx % 2 === 0 ? 70 : 54} height="8" rx="4" fill={idx === 0 ? accent : '#E2E8F0'} fillOpacity={idx === 0 ? 0.9 : 0.7} />
            </g>
          ))}
        </g>
      );
    case 'finance_freelance':
      return (
        <g>
          <rect x="44" y="48" width="166" height="174" rx="12" fill="#131924" stroke="#263144" />
          <rect x="64" y="70" width="76" height="8" rx="4" fill="#94A3B8" fillOpacity="0.55" />
          <rect x="64" y="90" width="116" height="22" rx="6" fill={accent} fillOpacity="0.88" />
          <rect x="64" y="132" width="126" height="30" rx="8" fill="#1B2332" />
          <rect x="64" y="172" width="126" height="30" rx="8" fill="#1B2332" />
          <rect x="230" y="48" width="206" height="174" rx="12" fill="#131924" stroke="#263144" />
          {[76, 118, 160].map((y, idx) => (
            <g key={y}>
              <rect x="250" y={y} width="166" height="24" rx="7" fill="#1A2230" />
              <rect x="250" y={y} width={[132, 98, 148][idx]} height="24" rx="7" fill={idx === 0 ? accent : deepTone} fillOpacity={idx === 0 ? 0.85 : 0.7} />
            </g>
          ))}
        </g>
      );
    case 'legal_docs':
      return (
        <g>
          <rect x="44" y="44" width="196" height="182" rx="12" fill="#131924" stroke="#263144" />
          {[70, 90, 110, 164, 184].map((y, i) => (
            <rect key={y} x="66" y={y} width={i % 2 === 0 ? 146 : 122} height="7" rx="3.5" fill="#94A3B8" fillOpacity="0.45" />
          ))}
          <rect x="62" y="128" width="160" height="24" rx="6" fill={accent} fillOpacity="0.2" stroke={accent} strokeOpacity="0.65" />
          <rect x="72" y="136" width="126" height="8" rx="4" fill="#F8FAFC" fillOpacity="0.88" />
          <rect x="258" y="66" width="178" height="138" rx="12" fill="#131924" stroke="#263144" />
          <rect x="258" y="66" width="5" height="138" rx="2.5" fill={accent} />
          <rect x="278" y="88" width="92" height="10" rx="5" fill={accent} fillOpacity="0.9" />
          <rect x="278" y="114" width="138" height="7" rx="3.5" fill="#E2E8F0" fillOpacity="0.7" />
          <rect x="278" y="132" width="122" height="7" rx="3.5" fill="#94A3B8" fillOpacity="0.5" />
          <rect x="278" y="164" width="84" height="20" rx="10" fill={deepTone} fillOpacity="0.85" />
        </g>
      );
    case 'devtools':
      return (
        <g>
          <rect x="44" y="44" width="392" height="182" rx="12" fill="#111620" stroke="#263144" />
          <circle cx="66" cy="64" r="4" fill="#475569" />
          <circle cx="80" cy="64" r="4" fill="#475569" />
          <circle cx="94" cy="64" r="4" fill={accent} />
          <line x1="44" y1="80" x2="436" y2="80" stroke="#1E293B" />
          <path d="M76 102V194M76 126H102M76 160H102M76 194H102" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
          <rect x="66" y="94" width="88" height="12" rx="6" fill={accent} fillOpacity="0.88" />
          <rect x="108" y="120" width="136" height="12" rx="6" fill="#E2E8F0" fillOpacity="0.75" />
          <rect x="256" y="120" width="76" height="12" rx="6" fill={deepTone} fillOpacity="0.85" />
          <rect x="108" y="154" width="112" height="12" rx="6" fill="#94A3B8" fillOpacity="0.55" />
          <rect x="108" y="188" width="164" height="12" rx="6" fill={accent} fillOpacity="0.45" />
        </g>
      );
    case 'games':
      return (
        <g>
          <rect x="52" y="46" width="178" height="178" rx="14" fill="#131924" stroke="#263144" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((cell) => {
            const cx = 68 + (cell % 3) * 50;
            const cy = 62 + Math.floor(cell / 3) * 50;
            return <rect key={cell} x={cx} y={cy} width="44" height="44" rx="8" fill={cell === 4 ? accent : '#1B2332'} fillOpacity={cell === 4 ? 0.85 : 1} />;
          })}
          <rect x="252" y="46" width="184" height="82" rx="12" fill="#131924" stroke={accent} strokeOpacity="0.55" />
          <rect x="270" y="68" width="96" height="9" rx="4.5" fill={accent} fillOpacity="0.9" />
          <rect x="270" y="88" width="142" height="7" rx="3.5" fill="#E2E8F0" fillOpacity="0.7" />
          <rect x="252" y="142" width="184" height="82" rx="12" fill="#131924" stroke="#263144" />
          <rect x="270" y="164" width="88" height="9" rx="4.5" fill={deepTone} fillOpacity="0.9" />
          <rect x="270" y="184" width="132" height="7" rx="3.5" fill="#94A3B8" fillOpacity="0.6" />
        </g>
      );
    default:
      return (
        <g>
          {[44, 178, 312].map((x, col) => (
            <g key={x}>
              <rect x={x} y="48" width="124" height="174" rx="12" fill="#131924" stroke="#263144" />
              <circle cx={x + 20} cy="68" r="4.5" fill={col === 1 ? accent : '#64748B'} />
              <rect x={x + 32} y="64" width="58" height="8" rx="4" fill="#E2E8F0" fillOpacity="0.75" />
              <rect x={x + 14} y="88" width="96" height="46" rx="8" fill="#1A2231" stroke={col === 1 ? accent : 'none'} strokeOpacity="0.55" />
              <rect x={x + 24} y="100" width="68" height="7" rx="3.5" fill="#E2E8F0" fillOpacity="0.8" />
              <rect x={x + 24} y="114" width="48" height="6" rx="3" fill="#94A3B8" fillOpacity="0.5" />
              <rect x={x + 14} y="146" width="96" height="46" rx="8" fill="#1A2231" />
              <rect x={x + 24} y="158" width="74" height="7" rx="3.5" fill="#94A3B8" fillOpacity="0.65" />
            </g>
          ))}
        </g>
      );
  }
}

export const StoreArtworkBanner: React.FC<StoreArtworkBannerProps> = ({ listing, className }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const primaryShot = listing.screenshotUrls?.[0] ?? '';

  useEffect(() => {
    setImgFailed(false);
  }, [primaryShot]);

  const showUploadedShot =
    Boolean(primaryShot) &&
    !imgFailed &&
    (primaryShot.includes('/media/') || primaryShot.startsWith('data:image/'));

  const palette = getEditorialAppPalette(listing.storeSlug);
  const gradId = `art_${listing.storeSlug.replace(/[^a-zA-Z0-9]/g, '_')}`;

  return (
    <div
      data-testid={`store-artwork-${listing.storeSlug}`}
      data-artwork-category={listing.category}
      className={`relative aspect-video w-full overflow-hidden bg-[#0D1118] ${className ?? ''}`.trim()}
    >
      {showUploadedShot ? (
        <img
          src={resolveMediaPreviewUrl(primaryShot)}
          alt={`${listing.title} preview`}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 480 270" aria-hidden="true" className="h-full w-full">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="480" y2="270" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={palette.backdropStart} />
              <stop offset="100%" stopColor={palette.backdropEnd} />
            </linearGradient>
          </defs>
          <rect width="480" height="270" fill={`url(#${gradId})`} />
          <circle cx="410" cy="36" r="155" fill={palette.accent} fillOpacity="0.16" />
          <circle cx="72" cy="244" r="135" fill={palette.to} fillOpacity="0.22" />
          {renderCategoryComposition(listing.category, palette.accent, palette.to)}
        </svg>
      )}
    </div>
  );
};
