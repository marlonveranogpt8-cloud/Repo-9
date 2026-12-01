import React, { useEffect, useMemo, useState } from 'react';
import { FIGHTER_BY_ID, type FighterId, type SkinId } from '../shared/gameData.ts';
import { renderCutscenePortrait } from '../game/cutscenePortraitRenderer.ts';

export interface DomainCutInBanner {
  id: string;
  casterName: string;
  fighterId: FighterId;
  skinId?: SkinId;
  domainName: string;
  primaryHex: number;
  isClash?: boolean;
  challengerName?: string;
  challengerFighterId?: FighterId;
  challengerSkinId?: SkinId;
  challengerDomainName?: string;
}

interface DomainCutInOverlayProps {
  banner: DomainCutInBanner | null;
}

/**
 * Quick 0.5s top-right corner toast for Domain Expansion / Domain Clash.
 * Never blocks the center 3D arena on phone or desktop so players always see where to attack.
 */
export const DomainCutInOverlay: React.FC<DomainCutInOverlayProps> = React.memo(({ banner }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!banner) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 500);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const fighter = banner ? FIGHTER_BY_ID[banner.fighterId] : FIGHTER_BY_ID.khen;
  const accentCss = banner
    ? `#${banner.primaryHex.toString(16).padStart(6, '0')}`
    : '#a855f7';

  const casterFaceUrl = useMemo(() => {
    if (!banner) return '';
    return renderCutscenePortrait(banner.fighterId, banner.skinId ?? 'ascended', 'domain-face');
  }, [banner?.fighterId, banner?.skinId]);

  const challengerFaceUrl = useMemo(() => {
    if (!banner?.isClash || !banner.challengerFighterId) return '';
    return renderCutscenePortrait(
      banner.challengerFighterId,
      banner.challengerSkinId ?? 'ascended',
      'domain-face'
    );
  }, [banner?.isClash, banner?.challengerFighterId, banner?.challengerSkinId]);

  return (
    <div
      data-testid="domain-cutin-overlay"
      aria-hidden={!visible}
      className={`fixed top-11 right-2 lg:top-14 lg:right-4 z-[60] pointer-events-none transition-all duration-150 ${
        visible && banner
          ? 'opacity-100 translate-x-0 scale-100'
          : 'opacity-0 translate-x-4 scale-95'
      }`}
    >
      <div
        className="w-[208px] lg:w-[276px] h-[44px] lg:h-[58px] rounded-xl bg-slate-950/95 border-2 px-1.5 lg:px-2.5 flex items-center gap-1.5 lg:gap-2 shadow-lg overflow-hidden"
        style={{
          borderColor: accentCss,
          boxShadow: `0 0 18px ${accentCss}55, 0 4px 14px rgba(2,6,23,0.75)`,
        }}
      >
        <div
          data-testid="domain-cutin-face"
          className="relative h-8 w-10 lg:h-11 lg:w-14 shrink-0 rounded-lg overflow-hidden border bg-slate-900 flex items-center justify-center"
          style={{
            borderColor: accentCss,
            backgroundImage: `radial-gradient(circle at center, ${accentCss}44 0%, #020617 78%)`,
          }}
        >
          {banner?.isClash && challengerFaceUrl ? (
            <div className="w-full h-full flex items-center justify-center">
              {casterFaceUrl && (
                <img
                  src={casterFaceUrl}
                  alt={banner.casterName}
                  className="w-1/2 h-full object-cover object-center"
                />
              )}
              <div className="w-px h-full bg-white" />
              <img
                src={challengerFaceUrl}
                alt={banner.challengerName ?? 'Challenger'}
                className="w-1/2 h-full object-cover object-center"
              />
            </div>
          ) : casterFaceUrl ? (
            <img
              src={casterFaceUrl}
              alt={banner?.casterName ?? fighter.name}
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <span className="font-manga text-xs lg:text-sm" style={{ color: accentCss }}>
              {fighter.name}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1 lg:gap-1.5">
            <span
              className="font-display text-[8px] lg:text-[9px] font-black tracking-wider uppercase px-1 py-0.2 rounded text-slate-950 shrink-0"
              style={{ backgroundColor: accentCss }}
            >
              {banner?.isClash ? 'CLASH' : 'DOMAIN'}
            </span>
            <span className="font-display text-[8.5px] lg:text-[10px] font-bold uppercase text-amber-300 truncate">
              {banner?.casterName ?? fighter.name}
              {banner?.isClash && banner.challengerName ? ` vs ${banner.challengerName}` : ''}
            </span>
          </div>
          <div className="font-manga text-[10.5px] lg:text-sm tracking-wide text-white uppercase truncate mt-0.5">
            {banner?.domainName ?? ''}
          </div>
        </div>
      </div>
    </div>
  );
});
