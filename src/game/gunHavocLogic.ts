import {
  MAP_BY_ID,
  getObstacleSupportY,
  resolveObstacleCollisions,
  type GameModeId,
  type GunWeaponId,
  type MapId,
  type ObstacleState,
  type ProjectileState,
  type TacticalItemKind,
} from '../shared/gameData.ts';
import { findEnterableBuildingAt } from './mapLogic.ts';

export type GunFireProjectileKind = Extract<
  ProjectileState['kind'],
  'gunBullet' | 'pellet' | 'rifleRound' | 'sniperBeam' | 'minigunRound'
>;

export interface GunWeaponSpec {
  id: GunWeaponId;
  label: string;
  shortLabel: string;
  tier: 0 | 1 | 2 | 3;
  isMelee: boolean;
  damage: number;
  staggerDamage: number;
  knockback: number;
  maxAmmo: number;
  cooldown: number;
  windup: number;
  duration: number;
  range: number;
  pellets: number;
  spreadRad: number;
  projSpeed: number;
  projRange: number;
  projKind: GunFireProjectileKind | null;
  pierceObstacles: boolean;
  color: string;
  colorHex: number;
  tracerHex: number;
}

export const GUN_SUPPLY_DROP_INTERVAL_SEC = 30.0;

export const GUN_WEAPONS: Record<GunWeaponId, GunWeaponSpec> = {
  knife: {
    id: 'knife',
    label: 'Tactical Knife',
    shortLabel: 'KNIFE',
    tier: 0,
    isMelee: true,
    damage: 14,
    staggerDamage: 16,
    knockback: 4.5,
    maxAmmo: 0,
    cooldown: 0.42,
    windup: 0.08,
    duration: 0.24,
    range: 3.15,
    pellets: 0,
    spreadRad: 0,
    projSpeed: 0,
    projRange: 0,
    projKind: null,
    pierceObstacles: false,
    color: '#cbd5e1',
    colorHex: 0xcbd5e1,
    tracerHex: 0xf8fafc,
  },
  pistol: {
    id: 'pistol',
    label: 'Combat Pistol',
    shortLabel: 'PISTOL',
    tier: 1,
    isMelee: false,
    damage: 18,
    staggerDamage: 14,
    knockback: 3.6,
    maxAmmo: 12,
    cooldown: 0.45,
    windup: 0.05,
    duration: 0.2,
    range: 20,
    pellets: 1,
    spreadRad: 0.02,
    projSpeed: 24,
    projRange: 20,
    projKind: 'gunBullet',
    pierceObstacles: false,
    color: '#38bdf8',
    colorHex: 0x38bdf8,
    tracerHex: 0xbae6fd,
  },
  shotgun: {
    id: 'shotgun',
    label: 'Breach Shotgun',
    shortLabel: 'SHOTGUN',
    tier: 2,
    isMelee: false,
    damage: 12,
    staggerDamage: 12,
    knockback: 6.2,
    maxAmmo: 6,
    cooldown: 0.85,
    windup: 0.08,
    duration: 0.3,
    range: 13,
    pellets: 5,
    spreadRad: 0.28,
    projSpeed: 22,
    projRange: 13,
    projKind: 'pellet',
    pierceObstacles: false,
    color: '#f97316',
    colorHex: 0xf97316,
    tracerHex: 0xfed7aa,
  },
  assault_rifle: {
    id: 'assault_rifle',
    label: 'Assault Rifle',
    shortLabel: 'RIFLE',
    tier: 2,
    isMelee: false,
    damage: 14,
    staggerDamage: 10,
    knockback: 2.8,
    maxAmmo: 24,
    cooldown: 0.22,
    windup: 0.04,
    duration: 0.16,
    range: 25,
    pellets: 1,
    spreadRad: 0.05,
    projSpeed: 29,
    projRange: 25,
    projKind: 'rifleRound',
    pierceObstacles: false,
    color: '#10b981',
    colorHex: 0x10b981,
    tracerHex: 0xa7f3d0,
  },
  sniper: {
    id: 'sniper',
    label: 'One-Shot Sniper',
    shortLabel: 'SNIPER',
    tier: 3,
    isMelee: false,
    damage: 250,
    staggerDamage: 75,
    knockback: 14.0,
    maxAmmo: 4,
    cooldown: 1.35,
    windup: 0.14,
    duration: 0.34,
    range: 44,
    pellets: 1,
    spreadRad: 0,
    projSpeed: 52,
    projRange: 44,
    projKind: 'sniperBeam',
    pierceObstacles: true,
    color: '#facc15',
    colorHex: 0xfacc15,
    tracerHex: 0xfef08a,
  },
  minigun: {
    id: 'minigun',
    label: 'Vulcan Minigun',
    shortLabel: 'MINIGUN',
    tier: 3,
    isMelee: false,
    damage: 9,
    staggerDamage: 6,
    knockback: 1.6,
    maxAmmo: 60,
    cooldown: 0.11,
    windup: 0.03,
    duration: 0.12,
    range: 26,
    pellets: 1,
    spreadRad: 0.12,
    projSpeed: 28,
    projRange: 26,
    projKind: 'minigunRound',
    pierceObstacles: false,
    color: '#f43f5e',
    colorHex: 0xf43f5e,
    tracerHex: 0xfecdd3,
  },
};

export function isGunHavocMode(gameMode: GameModeId | string | null | undefined): boolean {
  return gameMode === 'gun_supply_havoc';
}

export function getGunWeaponSpec(gunId: GunWeaponId | null | undefined): GunWeaponSpec {
  if (gunId && GUN_WEAPONS[gunId]) {
    return GUN_WEAPONS[gunId];
  }
  return GUN_WEAPONS.knife;
}

export interface GunHavocWaveLootPlan {
  wave: number;
  chestTier: 1 | 2 | 3;
  chestCount: number;
  groundGuns: Array<Exclude<GunWeaponId, 'knife'>>;
  chestGuns: Array<Exclude<GunWeaponId, 'knife'>>;
  throwables: TacticalItemKind[];
  callout: string;
}

export function getGunHavocWaveLoot(waveIndex: number): GunHavocWaveLootPlan {
  const wave = Math.max(0, Math.floor(waveIndex));
  const throwables: TacticalItemKind[] = ['frag_bomb', 'smoke_bomb', 'flashbang'];

  if (wave === 0) {
    return {
      wave,
      chestTier: 1,
      chestCount: 4,
      groundGuns: ['pistol', 'pistol', 'shotgun', 'pistol'],
      chestGuns: ['shotgun', 'pistol', 'assault_rifle', 'shotgun'],
      throwables,
      callout: 'SUPPLY WAVE 1 · GRAB GUNS & CHESTS!',
    };
  }

  if (wave === 1) {
    return {
      wave,
      chestTier: 2,
      chestCount: 4,
      groundGuns: ['shotgun', 'assault_rifle', 'shotgun', 'assault_rifle'],
      chestGuns: ['assault_rifle', 'shotgun', 'sniper', 'assault_rifle'],
      throwables,
      callout: 'SUPPLY WAVE 2 · HEAVY RIFLES & SHOTGUNS DROPPED!',
    };
  }

  return {
    wave,
    chestTier: 3,
    chestCount: 4,
    groundGuns: ['assault_rifle', 'sniper', 'minigun', 'sniper'],
    chestGuns: ['sniper', 'minigun', 'sniper', 'minigun'],
    throwables,
    callout: `SUPPLY WAVE ${wave + 1} · ONE-SHOT SNIPERS & MINIGUNS!`,
  };
}

function seededRand(seed: number): () => number {
  let state = (seed >>> 0) || 1337;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function generateGunHavocSpawnPoints(
  mapId: MapId,
  obstacles: ObstacleState[] | undefined,
  count: number,
  seed: number
): Array<{ x: number; y: number; z: number }> {
  const rand = seededRand(seed);
  const arenaRadius = MAP_BY_ID[mapId].arenaRadius;
  const maxR = Math.max(8, arenaRadius - 5.5);
  const minR = 4.2;
  const minSpacing = 4.5;
  const pts: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < count; i++) {
    let best: { x: number; y: number; z: number } | null = null;
    const isInnerBand = i % 2 === 0;
    const bandMinR = isInnerBand ? minR : Math.min(maxR * 0.45, 11.0);
    const bandMaxR = isInnerBand ? Math.min(maxR, Math.max(12.5, maxR * 0.52)) : maxR;

    for (let attempt = 0; attempt < 28; attempt++) {
      const baseAngle = ((i / Math.max(1, count)) * Math.PI * 2) + (rand() - 0.5) * 0.75;
      const r = bandMinR + rand() * Math.max(1.5, bandMaxR - bandMinR);
      const rawX = Math.cos(baseAngle) * r;
      const rawZ = Math.sin(baseAngle) * r;
      const safe = resolveObstacleCollisions(mapId, rawX, 0, rawZ, 0.95, obstacles);

      if (Math.hypot(safe.x, safe.z) > maxR) continue;
      if (findEnterableBuildingAt(mapId, safe.x, 0.5, safe.z)) continue;

      const tooClose = pts.some((p) => Math.hypot(p.x - safe.x, p.z - safe.z) < minSpacing);
      if (tooClose && attempt < 20) continue;

      const y = getObstacleSupportY(mapId, safe.x, 0.5, safe.z, 0.25, obstacles);
      best = {
        x: Number(safe.x.toFixed(2)),
        y: Number(y.toFixed(2)),
        z: Number(safe.z.toFixed(2)),
      };
      break;
    }

    if (!best) {
      const fallbackAngle = (i / Math.max(1, count)) * Math.PI * 2 + 0.35;
      const safe = resolveObstacleCollisions(
        mapId,
        Math.cos(fallbackAngle) * Math.min(10.5, maxR * 0.65),
        0,
        Math.sin(fallbackAngle) * Math.min(10.5, maxR * 0.65),
        0.9,
        obstacles
      );
      const y = getObstacleSupportY(mapId, safe.x, 0.5, safe.z, 0.25, obstacles);
      best = {
        x: Number(safe.x.toFixed(2)),
        y: Number(y.toFixed(2)),
        z: Number(safe.z.toFixed(2)),
      };
    }

    pts.push(best);
  }

  return pts;
}
