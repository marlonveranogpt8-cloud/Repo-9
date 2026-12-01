import type { MapId } from '../shared/gameData.ts';

export type WeatherPresetKind =
  | 'rain_mist'
  | 'dust_leaves'
  | 'sakura_embers'
  | 'volcano_ash'
  | 'meadow_seeds'
  | 'arcane_sparks';

export interface BiomeVisualProfile {
  mapId: MapId;
  // Custom anime sky dome gradient & celestial body
  skyZenithHex: number;
  skyMidHex: number;
  skyHorizonHex: number;
  skyGlowHex: number;
  sunDir: [number, number, number];
  sunColorHex: number;
  sunSize: number;
  sunHaloStrength: number;
  isCrescentMoon: boolean;
  starDensity: number;
  auroraStrength: number;
  auroraHex: number;
  // Stylized drifting cel-clouds
  cloudColorHex: number;
  cloudShadowHex: number;
  cloudSpeed: number;
  cloudCoverage: number;
  // Atmospheric fog + Three-point & IBL lighting rig
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyLightHex: number;
  keyLightIntensity: number;
  keyLightPos: [number, number, number];
  rimLightHex: number;
  rimLightIntensity: number;
  rimLightPos: [number, number, number];
  // Cel-rim accent for arena ground & structures
  celRimHex: number;
  celRimStrength: number;
  // Instanced 60 FPS biome weather
  weatherKind: WeatherPresetKind;
  weatherPrimaryHex: number;
  weatherSecondaryHex: number;
  // Lobby map vote card preview styling (kept 1:1 with in-arena atmosphere)
  biomeTag: string;
  cardGradientCss: string;
  cardAccentHex: string;
}

export const MAP_VISUAL_PROFILES: Record<MapId, BiomeVisualProfile> = {
  shibuya: {
    mapId: 'shibuya',
    skyZenithHex: 0x1d4ed8,
    skyMidHex: 0x60a5fa,
    skyHorizonHex: 0xfde68a,
    skyGlowHex: 0xfb923c,
    sunDir: [-0.48, 0.32, -0.82],
    sunColorHex: 0xfffbeb,
    sunSize: 0.055,
    sunHaloStrength: 0.72,
    isCrescentMoon: false,
    starDensity: 0.08,
    auroraStrength: 0.0,
    auroraHex: 0x38bdf8,
    cloudColorHex: 0xfff7ed,
    cloudShadowHex: 0x93c5fd,
    cloudSpeed: 0.014,
    cloudCoverage: 0.48,
    fogHex: 0xdbeafe,
    fogDensity: 0.0036,
    hemiSkyHex: 0xf0f9ff,
    hemiGroundHex: 0x475569,
    hemiIntensity: 1.05,
    keyLightHex: 0xffedd5,
    keyLightIntensity: 1.38,
    keyLightPos: [-26, 42, -32],
    rimLightHex: 0x38bdf8,
    rimLightIntensity: 0.56,
    rimLightPos: [24, 16, 26],
    celRimHex: 0x7dd3fc,
    celRimStrength: 0.24,
    weatherKind: 'rain_mist',
    weatherPrimaryHex: 0xbae6fd,
    weatherSecondaryHex: 0xfde047,
    biomeTag: 'Neon City · Skybridges',
    cardGradientCss: 'linear-gradient(135deg, #1d4ed8 0%, #38bdf8 58%, #fdba74 100%)',
    cardAccentHex: '#0284c7',
  },
  meadow: {
    mapId: 'meadow',
    skyZenithHex: 0x0284c7,
    skyMidHex: 0x38bdf8,
    skyHorizonHex: 0xfef3c7,
    skyGlowHex: 0xfacc15,
    sunDir: [0.52, 0.46, -0.72],
    sunColorHex: 0xfef9c3,
    sunSize: 0.062,
    sunHaloStrength: 0.85,
    isCrescentMoon: false,
    starDensity: 0.0,
    auroraStrength: 0.0,
    auroraHex: 0xfacc15,
    cloudColorHex: 0xffffff,
    cloudShadowHex: 0xbae6fd,
    cloudSpeed: 0.011,
    cloudCoverage: 0.52,
    fogHex: 0xfef3c7,
    fogDensity: 0.0044,
    hemiSkyHex: 0xfef9c3,
    hemiGroundHex: 0x78716c,
    hemiIntensity: 1.02,
    keyLightHex: 0xfff3c4,
    keyLightIntensity: 1.44,
    keyLightPos: [30, 46, -28],
    rimLightHex: 0x38bdf8,
    rimLightIntensity: 0.52,
    rimLightPos: [-24, 15, 22],
    celRimHex: 0xfde047,
    celRimStrength: 0.26,
    weatherKind: 'dust_leaves',
    weatherPrimaryHex: 0xfef08a,
    weatherSecondaryHex: 0x84cc16,
    biomeTag: 'Coliseum · Crypts',
    cardGradientCss: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 52%, #fde047 100%)',
    cardAccentHex: '#d97706',
  },
  temple: {
    mapId: 'temple',
    skyZenithHex: 0x2e1065,
    skyMidHex: 0x9d174d,
    skyHorizonHex: 0xfb923c,
    skyGlowHex: 0xfde047,
    sunDir: [-0.36, 0.34, -0.87],
    sunColorHex: 0xfef08a,
    sunSize: 0.072,
    sunHaloStrength: 0.78,
    isCrescentMoon: true,
    starDensity: 0.38,
    auroraStrength: 0.22,
    auroraHex: 0xf472b6,
    cloudColorHex: 0xfecdd3,
    cloudShadowHex: 0x581c87,
    cloudSpeed: 0.009,
    cloudCoverage: 0.44,
    fogHex: 0x6b2140,
    fogDensity: 0.0056,
    hemiSkyHex: 0xfdba74,
    hemiGroundHex: 0x312e81,
    hemiIntensity: 0.96,
    keyLightHex: 0xffd7ba,
    keyLightIntensity: 1.32,
    keyLightPos: [-24, 38, -30],
    rimLightHex: 0xf472b6,
    rimLightIntensity: 0.58,
    rimLightPos: [22, 14, 24],
    celRimHex: 0xfb923c,
    celRimStrength: 0.3,
    weatherKind: 'sakura_embers',
    weatherPrimaryHex: 0xf9a8d4,
    weatherSecondaryHex: 0xfdba74,
    biomeTag: 'Sakura Shrine · Koi',
    cardGradientCss: 'linear-gradient(135deg, #3b0764 0%, #be185d 54%, #fb923c 100%)',
    cardAccentHex: '#ea580c',
  },
  obsidian: {
    mapId: 'obsidian',
    skyZenithHex: 0x090418,
    skyMidHex: 0x4c1d95,
    skyHorizonHex: 0xc2410c,
    skyGlowHex: 0xf97316,
    sunDir: [0.42, 0.26, -0.86],
    sunColorHex: 0xfdba74,
    sunSize: 0.068,
    sunHaloStrength: 0.92,
    isCrescentMoon: false,
    starDensity: 0.46,
    auroraStrength: 0.45,
    auroraHex: 0xc084fc,
    cloudColorHex: 0xa855f7,
    cloudShadowHex: 0x1e1b4b,
    cloudSpeed: 0.017,
    cloudCoverage: 0.56,
    fogHex: 0x2e1042,
    fogDensity: 0.0062,
    hemiSkyHex: 0xc084fc,
    hemiGroundHex: 0x451a03,
    hemiIntensity: 0.94,
    keyLightHex: 0xfed7aa,
    keyLightIntensity: 1.32,
    keyLightPos: [24, 36, -28],
    rimLightHex: 0xa855f7,
    rimLightIntensity: 0.66,
    rimLightPos: [-22, 16, 24],
    celRimHex: 0xc084fc,
    celRimStrength: 0.34,
    weatherKind: 'volcano_ash',
    weatherPrimaryHex: 0xf97316,
    weatherSecondaryHex: 0xc084fc,
    biomeTag: 'Volcano · Magma Forge',
    cardGradientCss: 'linear-gradient(135deg, #0f172a 0%, #6b21a8 54%, #ea580c 100%)',
    cardAccentHex: '#9333ea',
  },
  grassfield: {
    mapId: 'grassfield',
    skyZenithHex: 0x0369a1,
    skyMidHex: 0x38bdf8,
    skyHorizonHex: 0xd9f99d,
    skyGlowHex: 0xfef08a,
    sunDir: [0.38, 0.58, -0.72],
    sunColorHex: 0xffffff,
    sunSize: 0.058,
    sunHaloStrength: 0.82,
    isCrescentMoon: false,
    starDensity: 0.0,
    auroraStrength: 0.0,
    auroraHex: 0x4ade80,
    cloudColorHex: 0xffffff,
    cloudShadowHex: 0xbae6fd,
    cloudSpeed: 0.012,
    cloudCoverage: 0.58,
    fogHex: 0xdcfce7,
    fogDensity: 0.0034,
    hemiSkyHex: 0xe0f2fe,
    hemiGroundHex: 0x166534,
    hemiIntensity: 1.1,
    keyLightHex: 0xfffbeb,
    keyLightIntensity: 1.42,
    keyLightPos: [26, 48, -24],
    rimLightHex: 0x86efac,
    rimLightIntensity: 0.52,
    rimLightPos: [-22, 16, 22],
    celRimHex: 0xbef264,
    celRimStrength: 0.22,
    weatherKind: 'meadow_seeds',
    weatherPrimaryHex: 0xfef9c3,
    weatherSecondaryHex: 0x86efac,
    biomeTag: 'Open Meadow · Orbs',
    cardGradientCss: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 48%, #4ade80 100%)',
    cardAccentHex: '#16a34a',
  },
  maze: {
    mapId: 'maze',
    skyZenithHex: 0x070b1a,
    skyMidHex: 0x1e3a8a,
    skyHorizonHex: 0x38bdf8,
    skyGlowHex: 0x22d3ee,
    sunDir: [-0.32, 0.44, -0.84],
    sunColorHex: 0xe0f2fe,
    sunSize: 0.064,
    sunHaloStrength: 0.78,
    isCrescentMoon: true,
    starDensity: 0.62,
    auroraStrength: 0.55,
    auroraHex: 0x22d3ee,
    cloudColorHex: 0x7dd3fc,
    cloudShadowHex: 0x1e1b4b,
    cloudSpeed: 0.01,
    cloudCoverage: 0.36,
    fogHex: 0x1e293b,
    fogDensity: 0.0048,
    hemiSkyHex: 0xbae6fd,
    hemiGroundHex: 0x0f172a,
    hemiIntensity: 1.0,
    keyLightHex: 0xe0f2fe,
    keyLightIntensity: 1.34,
    keyLightPos: [-24, 44, -26],
    rimLightHex: 0x22d3ee,
    rimLightIntensity: 0.65,
    rimLightPos: [24, 18, 22],
    celRimHex: 0x38bdf8,
    celRimStrength: 0.34,
    weatherKind: 'arcane_sparks',
    weatherPrimaryHex: 0x38bdf8,
    weatherSecondaryHex: 0xa5b4fc,
    biomeTag: 'Arcane Labyrinth',
    cardGradientCss: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 54%, #22d3ee 100%)',
    cardAccentHex: '#0ea5e9',
  },
  tsb_arena: {
    mapId: 'tsb_arena',
    skyZenithHex: 0x0284c7,
    skyMidHex: 0x38bdf8,
    skyHorizonHex: 0xe0f2fe,
    skyGlowHex: 0xfef08a,
    sunDir: [0.46, 0.56, -0.69],
    sunColorHex: 0xfffbeb,
    sunSize: 0.056,
    sunHaloStrength: 0.78,
    isCrescentMoon: false,
    starDensity: 0.0,
    auroraStrength: 0.0,
    auroraHex: 0x38bdf8,
    cloudColorHex: 0xffffff,
    cloudShadowHex: 0xbae6fd,
    cloudSpeed: 0.012,
    cloudCoverage: 0.48,
    fogHex: 0xe2e8f0,
    fogDensity: 0.0028,
    hemiSkyHex: 0xf0f9ff,
    hemiGroundHex: 0x64748b,
    hemiIntensity: 1.08,
    keyLightHex: 0xfffbeb,
    keyLightIntensity: 1.4,
    keyLightPos: [28, 48, -26],
    rimLightHex: 0x7dd3fc,
    rimLightIntensity: 0.48,
    rimLightPos: [-22, 18, 24],
    celRimHex: 0xbae6fd,
    celRimStrength: 0.22,
    weatherKind: 'dust_leaves',
    weatherPrimaryHex: 0xe2e8f0,
    weatherSecondaryHex: 0x94a3b8,
    biomeTag: 'TSB Concrete Courtyard',
    cardGradientCss: 'linear-gradient(135deg, #0284c7 0%, #64748b 56%, #cbd5e1 100%)',
    cardAccentHex: '#64748b',
  },
};

export interface WeatherParticleSeed {
  angle: number;
  radius: number;
  baseY: number;
  speed: number;
  bobSpeed: number;
  driftRate: number;
  scale: number;
  phase: number;
  variant: 0 | 1;
}

/**
 * Deterministically pre-allocates biome weather seeds at map construction time
 * so the 60 FPS update loop allocates zero objects per frame.
 */
export function createWeatherParticleSeeds(
  mapId: MapId,
  count: number
): WeatherParticleSeed[] {
  const safeCount = Math.max(8, Math.min(256, Math.round(count)));
  const profile = MAP_VISUAL_PROFILES[mapId];
  const seeds: WeatherParticleSeed[] = [];

  for (let i = 0; i < safeCount; i++) {
    const frac = i / safeCount;
    const h1 = ((i * 73 + 19) % 101) / 101;
    const h2 = ((i * 137 + 41) % 103) / 103;
    const h3 = ((i * 193 + 7) % 97) / 97;

    let speed = (i % 2 === 0 ? 1 : -1) * (0.1 + h1 * 0.14);
    let driftRate = 0.6 + h2 * 0.8;
    let baseY = 0.8 + h3 * 7.5;
    let radius = 6.5 + h1 * 42.0;

    if (profile.weatherKind === 'rain_mist') {
      speed = 0.04 + h1 * 0.05;
      driftRate = 3.2 + h2 * 2.4; // downward rain streak cycle
      baseY = 1.5 + h3 * 11.0;
    } else if (profile.weatherKind === 'sakura_embers') {
      speed = 0.08 + h1 * 0.12;
      driftRate = 0.85 + h2 * 0.65; // gentle falling flutter
      baseY = 1.2 + h3 * 9.5;
    } else if (profile.weatherKind === 'volcano_ash') {
      speed = (i % 2 === 0 ? 1 : -1) * (0.09 + h1 * 0.11);
      driftRate = 1.15 + h2 * 1.1; // rising thermal embers
      baseY = 0.6 + h3 * 9.0;
    } else if (profile.weatherKind === 'meadow_seeds') {
      speed = 0.07 + h1 * 0.09;
      driftRate = 0.35 + h2 * 0.35;
      baseY = 0.9 + h3 * 6.5;
      radius = 8.0 + h1 * 44.0;
    } else if (profile.weatherKind === 'arcane_sparks') {
      speed = (i % 2 === 0 ? 1 : -1) * (0.14 + h1 * 0.14);
      driftRate = 0.9 + h2 * 0.8;
      baseY = 0.8 + h3 * 7.8;
    }

    seeds.push({
      angle: frac * Math.PI * 2 + h2 * 0.5,
      radius,
      baseY,
      speed,
      bobSpeed: 1.2 + h3 * 1.4,
      driftRate,
      scale: 0.62 + h2 * 0.55,
      phase: h1 * Math.PI * 2,
      variant: i % 3 === 0 ? 1 : 0,
    });
  }

  return seeds;
}

/**
 * Generates crisp anime cel-shading gradient step values (0..255).
 */
export function computeToonRampBytes(bands: number): Uint8Array {
  const safeBands = Math.max(2, Math.min(6, Math.round(bands)));
  const out = new Uint8Array(safeBands);
  for (let i = 0; i < safeBands; i++) {
    const t = i / (safeBands - 1);
    out[i] = Math.round(84 + t * 171);
  }
  return out;
}
