import type { FighterId, SkinId } from './gameData.ts';

export interface SkinVfxPalette {
  fighterId: FighterId;
  skinId: SkinId;
  label: string;
  primaryHex: number;
  secondaryHex: number;
  coreHex: number;
  trailHex: number;
  additiveHex: number;
  smokeHex: number;
  domainFloorHex: number;
  domainDomeHex: number;
  primaryCss: string;
  secondaryCss: string;
  isDarkCore: boolean;
}

function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function makePalette(
  fighterId: FighterId,
  skinId: SkinId,
  label: string,
  primaryHex: number,
  secondaryHex: number,
  coreHex: number,
  trailHex: number,
  smokeHex: number,
  domainFloorHex: number,
  domainDomeHex: number,
  options?: { additiveHex?: number; isDarkCore?: boolean }
): SkinVfxPalette {
  const additiveHex = options?.additiveHex ?? primaryHex;
  const isDarkCore = options?.isDarkCore ?? false;
  return {
    fighterId,
    skinId,
    label,
    primaryHex,
    secondaryHex,
    coreHex,
    trailHex,
    additiveHex,
    smokeHex,
    domainFloorHex,
    domainDomeHex,
    primaryCss: hexToCss(isDarkCore ? coreHex : primaryHex),
    secondaryCss: hexToCss(secondaryHex),
    isDarkCore,
  };
}

export const SKIN_VFX_PALETTES: Record<FighterId, Record<SkinId, SkinVfxPalette>> = {
  marjohn: {
    classic: makePalette(
      'marjohn',
      'classic',
      'Seafoam Gale',
      0x2dd4bf,
      0x14b8a6,
      0x99f6e4,
      0x5eead4,
      0x334155,
      0x042f2e,
      0x2dd4bf
    ),
    special: makePalette(
      'marjohn',
      'special',
      'Scrap Dust',
      0xc88a36,
      0x78552b,
      0xfef3c7,
      0xd99b44,
      0xa8a29e,
      0x451a03,
      0xc88a36
    ),
    ascended: makePalette(
      'marjohn',
      'ascended',
      'Tempest Cobalt',
      0x0ea5e9,
      0x1d4ed8,
      0xbae6fd,
      0x38bdf8,
      0x1e293b,
      0x082f49,
      0x0ea5e9
    ),
  },
  prime: {
    classic: makePalette(
      'prime',
      'classic',
      'Blaze Magma',
      0xea580c,
      0xdc2626,
      0xfdba74,
      0xf97316,
      0x292524,
      0x431407,
      0xea580c
    ),
    special: makePalette(
      'prime',
      'special',
      'Raincloud Indigo',
      0x3b82f6,
      0x1e40af,
      0x93c5fd,
      0x60a5fa,
      0x475569,
      0x172554,
      0x3b82f6
    ),
    ascended: makePalette(
      'prime',
      'ascended',
      'Asura Hellfire',
      0xf43f5e,
      0xbe123c,
      0xfda4af,
      0xfb7185,
      0x1c1917,
      0x4c0519,
      0xf43f5e
    ),
  },
  damen: {
    classic: makePalette(
      'damen',
      'classic',
      'High Noon Amber',
      0xf59e0b,
      0xd97706,
      0xfef3c7,
      0xfbbf24,
      0x57534e,
      0x451a03,
      0xf59e0b
    ),
    special: makePalette(
      'damen',
      'special',
      'Solar Outlaw',
      0xfde047,
      0xeab308,
      0xfefce8,
      0xfef08a,
      0xd6d3d1,
      0x713f12,
      0xfde047
    ),
    ascended: makePalette(
      'damen',
      'ascended',
      'Obsidian Emo',
      0x09090b,
      0x18181b,
      0xcbd5e1,
      0x94a3b8,
      0x09090b,
      0x050507,
      0x334155,
      { additiveHex: 0xcbd5e1, isDarkCore: true }
    ),
  },
  khen: {
    classic: makePalette(
      'khen',
      'classic',
      'Void Phantom',
      0xa855f7,
      0x7e22ce,
      0xe9d5ff,
      0xc084fc,
      0x1e1b4b,
      0x2e1065,
      0xa855f7
    ),
    special: makePalette(
      'khen',
      'special',
      'GM Spirit Duo',
      0x06b6d4,
      0x0f766e,
      0xa5f3fc,
      0x22d3ee,
      0x134e4a,
      0x083344,
      0x06b6d4
    ),
    ascended: makePalette(
      'khen',
      'ascended',
      'Abyssal Monarch',
      0xe879f9,
      0xa21caf,
      0xf5d0fe,
      0xf0abfc,
      0x3b0764,
      0x4a044e,
      0xe879f9
    ),
  },
  jm: {
    classic: makePalette(
      'jm',
      'classic',
      'Seraphim Cyan-Gold',
      0xfacc15,
      0x06b6d4,
      0xfef9c3,
      0xfde047,
      0x0891b2,
      0x422006,
      0xfacc15
    ),
    special: makePalette(
      'jm',
      'special',
      'Golden Monarch',
      0x10b981,
      0xeab308,
      0xa7f3d0,
      0x34d399,
      0x064e3b,
      0x022c22,
      0x10b981
    ),
    ascended: makePalette(
      'jm',
      'ascended',
      'Yin & Yang Archangel',
      0x0f172a,
      0xf8fafc,
      0xfefce8,
      0xe2e8f0,
      0x090d16,
      0x050507,
      0xf8fafc,
      { additiveHex: 0xf8fafc, isDarkCore: true }
    ),
  },
};

export function resolveSkinVfxPalette(
  fighterId?: FighterId | null,
  skinId?: SkinId | null
): SkinVfxPalette {
  const fKey: FighterId = fighterId && SKIN_VFX_PALETTES[fighterId] ? fighterId : 'marjohn';
  const sKey: SkinId = skinId && SKIN_VFX_PALETTES[fKey][skinId] ? skinId : 'classic';
  return SKIN_VFX_PALETTES[fKey][sKey];
}

export function resolveEventSkinPalette(
  fighterId?: FighterId | null,
  skinId?: SkinId | null,
  fallbackHex?: number
): SkinVfxPalette {
  if (fighterId && SKIN_VFX_PALETTES[fighterId]) {
    return resolveSkinVfxPalette(fighterId, skinId);
  }
  const base = resolveSkinVfxPalette('damen', 'classic');
  if (typeof fallbackHex === 'number' && Number.isFinite(fallbackHex)) {
    return {
      ...base,
      primaryHex: fallbackHex,
      trailHex: fallbackHex,
      additiveHex: fallbackHex,
      domainDomeHex: fallbackHex,
      primaryCss: hexToCss(fallbackHex),
    };
  }
  return base;
}
