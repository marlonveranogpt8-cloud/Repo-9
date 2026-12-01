import React from 'react';
import type { FighterId, SkinId } from '../shared/gameData.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';

interface FighterLockBadgeProps {
  fighterId: FighterId;
  skinId: SkinId;
  size?: 'sm' | 'md';
}

const toHex = (hexNum: number): string => `#${hexNum.toString(16).padStart(6, '0')}`;

export const FighterLockBadge: React.FC<FighterLockBadgeProps> = ({
  fighterId,
  skinId,
  size = 'md',
}) => {
  const pal = resolveSkinVfxPalette(fighterId, skinId);
  const primary = toHex(pal.primaryHex);
  const secondary = toHex(pal.secondaryHex);
  const accent = toHex(pal.additiveHex);
  const dimClass = size === 'sm' ? 'w-7 h-7' : 'w-9 h-9 sm:w-10 sm:h-10';

  return (
    <div
      data-testid={`locked-fighter-bust-${fighterId}`}
      className={`${dimClass} animate-lock-bust-pop rounded-full p-0.5 shadow-[0_6px_14px_rgba(15,23,42,0.34)] border-2 border-slate-950 flex items-center justify-center shrink-0`}
      style={{
        background: `radial-gradient(circle at 35% 30%, ${accent}, ${primary} 68%, #0f172a 100%)`,
      }}
    >
      <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
        {/* Stylized Character Bust Silhouette per Fighter */}
        {fighterId === 'marjohn' && (
          <g>
            {/* Wind headband tails */}
            <path d="M5 17 Q2 13 6 10 L11 13 Z" fill={accent} />
            <circle cx="18" cy="17" r="7.5" fill="#fde68a" stroke="#0f172a" strokeWidth="1.4" />
            {/* Headband */}
            <rect x="10" y="11.5" width="16" height="4" rx="1.5" fill={primary} stroke="#0f172a" strokeWidth="1.1" />
            {/* Wind scarf & shoulders */}
            <path d="M8 31 C9 24, 27 24, 28 31 Z" fill={secondary} stroke="#0f172a" strokeWidth="1.3" />
            {/* Eyes */}
            <path d="M13 17.5 L16.5 18.2 M23 17.5 L19.5 18.2" stroke="#0f172a" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        )}
        {fighterId === 'prime' && (
          <g>
            {/* Asura horns */}
            <path d="M10 13 L6 6 L14 11 Z" fill={accent} stroke="#0f172a" strokeWidth="1.1" />
            <path d="M26 13 L30 6 L22 11 Z" fill={accent} stroke="#0f172a" strokeWidth="1.1" />
            {/* Armored shoulders */}
            <path d="M7 31 C8 24, 28 24, 29 31 Z" fill={primary} stroke="#0f172a" strokeWidth="1.3" />
            <circle cx="18" cy="17.5" r="7.5" fill="#fed7aa" stroke="#0f172a" strokeWidth="1.4" />
            {/* Crimson glowing visor */}
            <polygon points="11.5,15.5 24.5,15.5 23,19.2 13,19.2" fill="#0f172a" />
            <line x1="13" y1="17.3" x2="23" y2="17.3" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          </g>
        )}
        {fighterId === 'damen' && (
          <g>
            {/* Outlaw coat */}
            <path d="M8 31 C9 24, 27 24, 28 31 Z" fill={secondary} stroke="#0f172a" strokeWidth="1.3" />
            <circle cx="18" cy="18.5" r="7" fill="#fde68a" stroke="#0f172a" strokeWidth="1.3" />
            {/* Cowboy hat brim + crown */}
            <path d="M9 14 L13 7 L23 7 L27 14 Z" fill={primary} stroke="#0f172a" strokeWidth="1.3" />
            <ellipse cx="18" cy="14" rx="13" ry="2.6" fill={primary} stroke="#0f172a" strokeWidth="1.3" />
            {/* Sunglasses */}
            <rect x="12" y="16.8" width="5.2" height="3" rx="0.8" fill="#0f172a" />
            <rect x="18.8" y="16.8" width="5.2" height="3" rx="0.8" fill="#0f172a" />
            <line x1="17.2" y1="18" x2="18.8" y2="18" stroke="#0f172a" strokeWidth="1.2" />
          </g>
        )}
        {fighterId === 'khen' && (
          <g>
            {/* Shadow cowl & crescent horns */}
            <path d="M11 11 L8 5 L15 9.5 Z" fill={accent} stroke="#0f172a" strokeWidth="1" />
            <path d="M25 11 L28 5 L21 9.5 Z" fill={accent} stroke="#0f172a" strokeWidth="1" />
            <path d="M8 31 C9 24, 27 24, 28 31 Z" fill="#1e1b4b" stroke="#0f172a" strokeWidth="1.3" />
            <circle cx="18" cy="17.5" r="7.6" fill="#0f172a" stroke={primary} strokeWidth="1.3" />
            {/* Glowing assassin slits */}
            <polygon points="12.5,16.5 16.5,17.5 13,18.8" fill={accent} />
            <polygon points="23.5,16.5 19.5,17.5 23,18.8" fill={accent} />
            {/* Scarf */}
            <path d="M10.5 21 Q18 24.5 25.5 21 L24 25 Q18 27 12 25 Z" fill={primary} />
          </g>
        )}
        {fighterId === 'jm' && (
          <g>
            {/* Sovereign wings hint */}
            <path d="M6 26 L2 16 L10 21 Z" fill={accent} stroke="#0f172a" strokeWidth="1" />
            <path d="M30 26 L34 16 L26 21 Z" fill={accent} stroke="#0f172a" strokeWidth="1" />
            <path d="M8 31 C9 24, 27 24, 28 31 Z" fill={secondary} stroke="#0f172a" strokeWidth="1.3" />
            <circle cx="18" cy="18" r="7.2" fill="#fef3c7" stroke="#0f172a" strokeWidth="1.3" />
            {/* Crown */}
            <polygon points="10.5,13.5 12,7 15.5,11 18,5.5 20.5,11 24,7 25.5,13.5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" strokeLinejoin="round" />
            {/* Fierce eyes */}
            <circle cx="15" cy="18" r="1.4" fill="#0f172a" />
            <circle cx="21" cy="18" r="1.4" fill="#0f172a" />
          </g>
        )}
      </svg>
    </div>
  );
};
