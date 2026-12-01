import type { FighterId, MapId, SkinId } from '../shared/gameData.ts';
import type { EmoteId } from '../shared/emotes.ts';
import type { CustomHudLayout } from '../shared/hudLayout.ts';

export const ADMIN_EMAILS = [
  'sullenshades@gmail.com',
] as const;

export const ADMIN_EMAIL = ADMIN_EMAILS[0];
export const MAX_MATCH_HISTORY = 15;
export const GOOGLE_BONUS_COINS = 1000;
export const GUEST_STARTING_COINS = 0;

export function isAdminEmail(email: string | null | undefined): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  if (!normalized) return false;
  return (ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export type OnlineStatus = 'online' | 'in-match' | 'offline';

export const MAX_PERMANENT_NAME_LENGTH = 20;
export const MIN_PERMANENT_NAME_LENGTH = 2;

export function normalizePermanentName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_PERMANENT_NAME_LENGTH);
}

export function toUsernameLookupKey(raw: string): string {
  return normalizePermanentName(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, MAX_PERMANENT_NAME_LENGTH);
}

export function validatePermanentName(raw: string): {
  valid: boolean;
  cleaned: string;
  usernameKey: string;
  error: string | null;
} {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { valid: false, cleaned: '', usernameKey: '', error: 'Please enter a permanent fighter name.' };
  }
  if (cleaned.length < MIN_PERMANENT_NAME_LENGTH) {
    return {
      valid: false,
      cleaned,
      usernameKey: '',
      error: `Name must be at least ${MIN_PERMANENT_NAME_LENGTH} characters.`,
    };
  }
  if (cleaned.length > MAX_PERMANENT_NAME_LENGTH) {
    return {
      valid: false,
      cleaned: cleaned.slice(0, MAX_PERMANENT_NAME_LENGTH),
      usernameKey: '',
      error: `Name cannot exceed ${MAX_PERMANENT_NAME_LENGTH} characters.`,
    };
  }
  if (!/^[A-Za-z0-9 _.-]+$/.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      usernameKey: '',
      error: 'Use only letters, numbers, spaces, _ or -.',
    };
  }
  const usernameKey = toUsernameLookupKey(cleaned);
  if (usernameKey.length < MIN_PERMANENT_NAME_LENGTH) {
    return {
      valid: false,
      cleaned,
      usernameKey: '',
      error: 'Include at least 2 letters or numbers.',
    };
  }
  return { valid: true, cleaned, usernameKey, error: null };
}

export interface CloudMatchHistoryEntry {
  matchId: string;
  mapId: MapId;
  fighterId: FighterId;
  won: boolean;
  kills: number;
  damageDealt: number;
  coinsEarned: number;
  mode: string;
  timestampMs: number;
}

export interface CloudUserProfile {
  uid: string;
  email: string;
  displayName: string;
  nameLocked?: boolean;
  usernameKey?: string;
  photoURL: string;
  role: 'player' | 'admin';
  onlineStatus: OnlineStatus;
  coins: number;
  googleBonusClaimed?: boolean;
  tutorialCompleted?: boolean;
  wins: number;
  losses: number;
  totalKOs: number;
  matchesPlayed: number;
  favoriteFighter: FighterId;
  unlockedSkins: string[];
  equippedSkins?: Partial<Record<FighterId, SkinId>>;
  unlockedEmotes?: EmoteId[];
  equippedEmotes?: EmoteId[];
  hudLayout?: CustomHudLayout;
  matchHistory: CloudMatchHistoryEntry[];
  banned: boolean;
  createdAtMs: number;
  lastLoginMs: number;
  lastInteractionMs?: number;
}

export function shouldGrantGoogleBonus(profile: { googleBonusClaimed?: boolean } | null | undefined): boolean {
  if (!profile) return true;
  return profile.googleBonusClaimed !== true;
}

export function computeFavoriteFighterFromHistory(
  history: CloudMatchHistoryEntry[],
  fallback: FighterId
): FighterId {
  if (history.length === 0) return fallback;
  const counts = new Map<FighterId, number>();
  for (const h of history) {
    counts.set(h.fighterId, (counts.get(h.fighterId) ?? 0) + 1);
  }
  let top = fallback;
  let topCount = -1;
  for (const [fid, count] of counts.entries()) {
    if (count > topCount) {
      topCount = count;
      top = fid;
    }
  }
  return top;
}

export interface ArenaEntryGateParams {
  isPlaceholderConfig: boolean;
  hasCloudUser: boolean;
  nameLocked?: boolean;
  hasLocalAccount: boolean;
  isGuest?: boolean;
  isBanned: boolean;
  connectionStatus?: 'connecting' | 'connected' | 'disconnected';
}

export function canEnterArena(params: ArenaEntryGateParams): {
  allowed: boolean;
  reason: string | null;
} {
  if (params.isBanned) {
    return {
      allowed: false,
      reason: 'This account is currently flagged/suspended.',
    };
  }
  const signedIn = params.isGuest
    ? true
    : params.isPlaceholderConfig
    ? params.hasCloudUser || params.hasLocalAccount
    : params.hasCloudUser;
  if (!signedIn) {
    return {
      allowed: false,
      reason: 'Sign in with Google or continue as Guest to play.',
    };
  }
  if (!params.isGuest && !params.isPlaceholderConfig && params.hasCloudUser && params.nameLocked === false) {
    return {
      allowed: false,
      reason: 'Lock in your permanent fighter name first.',
    };
  }
  if (params.connectionStatus && params.connectionStatus !== 'connected') {
    return {
      allowed: false,
      reason: 'Connecting to arena server...',
    };
  }
  return { allowed: true, reason: null };
}

