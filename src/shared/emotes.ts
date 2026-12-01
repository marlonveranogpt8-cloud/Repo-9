export type EmoteId =
  | 'take_the_l'
  | 'point_laugh'
  | 'bring_it_on'
  | 'slow_clap'
  | 'crybaby'
  | 'yawn_stretch'
  | 'sweep_trash'
  | 'throat_slash'
  | 'sip_tea'
  | 'cossack_kick'
  | 'double_bicep'
  | 'boss_hover';

export interface EmoteDefinition {
  id: EmoteId;
  name: string;
  shortLabel: string;
  price: number;
  isStarter: boolean;
  calloutText: string;
  accentHex: string;
  calloutColor: string;
  description: string;
  loopDurationSec: number;
}

export const MAX_EQUIPPED_EMOTES = 6;

export const EMOTES: EmoteDefinition[] = [
  {
    id: 'take_the_l',
    name: 'Take the L',
    shortLabel: 'L DANCE',
    price: 0,
    isStarter: true,
    calloutText: 'L',
    accentHex: '#ef4444',
    calloutColor: '#ef4444',
    description: 'High-energy alternating hop kicks with a glowing L held at the forehead.',
    loopDurationSec: 0.72,
  },
  {
    id: 'point_laugh',
    name: 'Point & Laugh',
    shortLabel: 'LAUGH',
    price: 0,
    isStarter: true,
    calloutText: 'HA! HA! HA!',
    accentHex: '#f59e0b',
    calloutColor: '#facc15',
    description: 'Lean forward, point straight ahead, and slap your knee laughing.',
    loopDurationSec: 0.56,
  },
  {
    id: 'bring_it_on',
    name: 'Bring It On!',
    shortLabel: 'BRING IT',
    price: 0,
    isStarter: true,
    calloutText: 'COME ON!',
    accentHex: '#f97316',
    calloutColor: '#fb923c',
    description: 'Drop into a wide martial stance and beckon inward with an aura flare.',
    loopDurationSec: 0.9,
  },
  {
    id: 'slow_clap',
    name: 'Slow Clap',
    shortLabel: 'CLAP',
    price: 0,
    isStarter: true,
    calloutText: '*clap... clap...*',
    accentHex: '#94a3b8',
    calloutColor: '#e2e8f0',
    description: 'Deadpan gaze and deliberately slow, unimpressed applause.',
    loopDurationSec: 1.1,
  },
  {
    id: 'crybaby',
    name: 'Crybaby / Fake Tears',
    shortLabel: 'CRYBABY',
    price: 500,
    isStarter: false,
    calloutText: 'BOO HOO!',
    accentHex: '#38bdf8',
    calloutColor: '#38bdf8',
    description: 'Rub both eyes dramatically while cartoon water-tears spray outward.',
    loopDurationSec: 0.68,
  },
  {
    id: 'yawn_stretch',
    name: 'Yawn & Stretch',
    shortLabel: 'YAWN',
    price: 500,
    isStarter: false,
    calloutText: 'YAAAWN...',
    accentHex: '#818cf8',
    calloutColor: '#a5b4fc',
    description: 'Stretch both arms overhead with a wide yawn and floating sleepy bubbles.',
    loopDurationSec: 1.6,
  },
  {
    id: 'sweep_trash',
    name: 'Sweep the Trash',
    shortLabel: 'SWEEP',
    price: 750,
    isStarter: false,
    calloutText: 'SWEPT!',
    accentHex: '#a16207',
    calloutColor: '#fde047',
    description: 'Dismissively sweep the floor with a broom, kicking up dust puffs.',
    loopDurationSec: 0.85,
  },
  {
    id: 'throat_slash',
    name: "Throat Slash (You're Done)",
    shortLabel: 'DONE',
    price: 750,
    isStarter: false,
    calloutText: "YOU'RE DONE",
    accentHex: '#dc2626',
    calloutColor: '#f87171',
    description: 'Smirk and draw a thumb across the throat with a sharp eye glint flash.',
    loopDurationSec: 1.4,
  },
  {
    id: 'sip_tea',
    name: 'Sit & Sip Tea',
    shortLabel: 'SIP TEA',
    price: 1000,
    isStarter: false,
    calloutText: '*sip*',
    accentHex: '#10b981',
    calloutColor: '#6ee7b7',
    description: 'Float cross-legged above the arena and calmly sip from a steaming teacup.',
    loopDurationSec: 1.8,
  },
  {
    id: 'cossack_kick',
    name: 'Cossack Kick Dance',
    shortLabel: 'COSSACK',
    price: 1000,
    isStarter: false,
    calloutText: 'HOP! HOP!',
    accentHex: '#eab308',
    calloutColor: '#fde047',
    description: 'Cross arms across the chest and fire rapid alternating squat kicks.',
    loopDurationSec: 0.56,
  },
  {
    id: 'double_bicep',
    name: 'Backflip Double-Bicep Flex',
    shortLabel: 'FLEX',
    price: 1250,
    isStarter: false,
    calloutText: 'BUILT DIFF!',
    accentHex: '#f59e0b',
    calloutColor: '#fef08a',
    description: 'Snap a clean 360 mid-air backflip into a sparkling double-bicep pose.',
    loopDurationSec: 1.6,
  },
  {
    id: 'boss_hover',
    name: 'Anime Boss Hover',
    shortLabel: 'BOSS HOVER',
    price: 1500,
    isStarter: false,
    calloutText: 'KNEEL.',
    accentHex: '#a855f7',
    calloutColor: '#d8b4fe',
    description: 'Fold arms, tilt chin up with glowing eyes, and hover over swirling wind rings.',
    loopDurationSec: 1.2,
  },
];

export const EMOTE_BY_ID: Record<EmoteId, EmoteDefinition> = EMOTES.reduce(
  (acc, emote) => {
    acc[emote.id] = emote;
    return acc;
  },
  {} as Record<EmoteId, EmoteDefinition>
);

export const ALL_EMOTE_IDS: EmoteId[] = EMOTES.map((e) => e.id);

export const STARTER_EMOTE_IDS: EmoteId[] = EMOTES.filter((e) => e.isStarter).map((e) => e.id);

export const DEFAULT_EQUIPPED_EMOTES: EmoteId[] = [
  'take_the_l',
  'point_laugh',
  'bring_it_on',
  'slow_clap',
  'take_the_l',
  'point_laugh',
];

export function isEmoteId(value: unknown): value is EmoteId {
  return typeof value === 'string' && value in EMOTE_BY_ID;
}

export function sanitizeUnlockedEmotes(raw?: readonly string[] | null): EmoteId[] {
  const seen = new Set<EmoteId>(STARTER_EMOTE_IDS);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (isEmoteId(id)) {
        seen.add(id);
      }
    }
  }
  return Array.from(seen);
}

export function sanitizeEquippedEmotes(
  raw: readonly string[] | null | undefined,
  unlocked: readonly string[]
): EmoteId[] {
  const unlockedSet = new Set(sanitizeUnlockedEmotes(unlocked));
  const result: EmoteId[] = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < MAX_EQUIPPED_EMOTES; i++) {
      const candidate = raw[i];
      if (isEmoteId(candidate) && unlockedSet.has(candidate)) {
        result.push(candidate);
      } else {
        result.push(DEFAULT_EQUIPPED_EMOTES[i]);
      }
    }
  }
  while (result.length < MAX_EQUIPPED_EMOTES) {
    result.push(DEFAULT_EQUIPPED_EMOTES[result.length]);
  }
  return result.slice(0, MAX_EQUIPPED_EMOTES);
}

export function isEmoteUnlocked(unlocked: readonly string[], emoteId: EmoteId): boolean {
  if (EMOTE_BY_ID[emoteId]?.isStarter) return true;
  return unlocked.includes(emoteId);
}

export function getEmotePrice(emoteId: EmoteId): number {
  return EMOTE_BY_ID[emoteId]?.price ?? 0;
}

export function purchaseEmote(
  coins: number,
  unlocked: readonly string[],
  emoteId: EmoteId
): { ok: true; coins: number; unlockedEmotes: EmoteId[] } | { ok: false; reason: string } {
  const cleanUnlocked = sanitizeUnlockedEmotes(unlocked);
  if (isEmoteUnlocked(cleanUnlocked, emoteId)) {
    return { ok: false, reason: 'Emote already unlocked' };
  }
  const price = getEmotePrice(emoteId);
  if (coins < price) {
    return { ok: false, reason: `Need ${price} Coins (have ${coins})` };
  }
  return {
    ok: true,
    coins: coins - price,
    unlockedEmotes: [...cleanUnlocked, emoteId],
  };
}

export function assignEmoteWheelSlot(
  equipped: readonly string[],
  unlocked: readonly string[],
  slotIndex: number,
  emoteId: EmoteId
): { ok: true; equippedEmotes: EmoteId[] } | { ok: false; reason: string } {
  if (slotIndex < 0 || slotIndex >= MAX_EQUIPPED_EMOTES) {
    return { ok: false, reason: 'Invalid emote slot' };
  }
  const cleanUnlocked = sanitizeUnlockedEmotes(unlocked);
  if (!isEmoteUnlocked(cleanUnlocked, emoteId)) {
    return { ok: false, reason: 'Unlock this emote first' };
  }
  const next = sanitizeEquippedEmotes(equipped, cleanUnlocked);
  next[slotIndex] = emoteId;
  return { ok: true, equippedEmotes: next };
}
