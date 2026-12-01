import { User, browserLocalPersistence, setPersistence, signInWithPopup, signOut } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  persistenceReadyPromise,
} from '../firebase.ts';
import { syncLeaderboardEntry } from './firebaseSocial.ts';
import type { FighterId, MapId, SkinId } from '../shared/gameData.ts';
import {
  DEFAULT_EQUIPPED_EMOTES,
  type EmoteId,
  STARTER_EMOTE_IDS,
  purchaseEmote,
  sanitizeEquippedEmotes,
  sanitizeUnlockedEmotes,
} from '../shared/emotes.ts';
import { type CustomHudLayout, sanitizeHudLayout } from '../shared/hudLayout.ts';
import { STARTING_COINS, sanitizeEquippedSkinsMap } from './accountStore.ts';

import {
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  GOOGLE_BONUS_COINS,
  MAX_MATCH_HISTORY,
  MAX_PERMANENT_NAME_LENGTH,
  computeFavoriteFighterFromHistory,
  isAdminEmail,
  shouldGrantGoogleBonus,
  validatePermanentName,
  type CloudMatchHistoryEntry,
  type CloudUserProfile,
  type OnlineStatus,
} from './userLogic.ts';

export {
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  MAX_MATCH_HISTORY,
  MAX_PERMANENT_NAME_LENGTH,
  computeFavoriteFighterFromHistory,
  isAdminEmail,
  validatePermanentName,
  type CloudMatchHistoryEntry,
  type CloudUserProfile,
  type OnlineStatus,
};

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

const VALID_FIGHTERS: FighterId[] = ['marjohn', 'prime', 'damen', 'khen', 'jm'];

function sanitizeFighter(f: unknown): FighterId {
  return VALID_FIGHTERS.includes(f as FighterId) ? (f as FighterId) : 'prime';
}

function sanitizeDisplayName(raw: string | null | undefined, email: string): string {
  const base = (raw || email.split('@')[0] || 'Fighter').trim().replace(/\s+/g, ' ');
  return (base || 'Fighter').slice(0, 64);
}

function parseMatchHistory(raw: unknown): CloudMatchHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_MATCH_HISTORY).map((item) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      matchId: String(rec.matchId || '').slice(0, 64),
      mapId: (['shibuya', 'meadow', 'temple', 'obsidian', 'grassfield', 'maze'].includes(String(rec.mapId))
        ? String(rec.mapId)
        : 'shibuya') as MapId,
      fighterId: sanitizeFighter(rec.fighterId),
      won: Boolean(rec.won),
      kills: Number.isFinite(Number(rec.kills)) ? Math.max(0, Math.round(Number(rec.kills))) : 0,
      damageDealt: Number.isFinite(Number(rec.damageDealt))
        ? Math.max(0, Math.round(Number(rec.damageDealt)))
        : 0,
      coinsEarned: Number.isFinite(Number(rec.coinsEarned))
        ? Math.max(0, Math.round(Number(rec.coinsEarned)))
        : 0,
      mode: String(rec.mode || 'arena').slice(0, 24),
      timestampMs: Number.isFinite(Number(rec.timestampMs)) ? Number(rec.timestampMs) : Date.now(),
    };
  });
}

export function normalizeCloudUserDoc(id: string, data: Record<string, unknown>): CloudUserProfile {
  const email = String(data.email || '').slice(0, 160);
  const statusRaw = String(data.onlineStatus || 'offline');
  const onlineStatus: OnlineStatus =
    statusRaw === 'online' || statusRaw === 'in-match' || statusRaw === 'offline'
      ? statusRaw
      : 'offline';
  const unlockedEmotes = sanitizeUnlockedEmotes(
    Array.isArray(data.unlockedEmotes) ? (data.unlockedEmotes as string[]) : null
  );
  const equippedEmotes = sanitizeEquippedEmotes(
    Array.isArray(data.equippedEmotes) ? (data.equippedEmotes as string[]) : null,
    unlockedEmotes
  );
  const nameLocked = Boolean(data.nameLocked);
  const usernameKey =
    typeof data.usernameKey === 'string' ? data.usernameKey.slice(0, MAX_PERMANENT_NAME_LENGTH) : '';
  return {
    uid: String(data.uid || id).slice(0, 128),
    email,
    displayName: sanitizeDisplayName(typeof data.displayName === 'string' ? data.displayName : null, email),
    nameLocked,
    usernameKey,
    photoURL: String(data.photoURL || '').slice(0, 512),
    role: data.role === 'admin' ? 'admin' : 'player',
    onlineStatus,
    coins: Number.isFinite(Number(data.coins)) ? Math.max(0, Math.round(Number(data.coins))) : GOOGLE_BONUS_COINS,
    googleBonusClaimed: Boolean(data.googleBonusClaimed),
    wins: Number.isFinite(Number(data.wins)) ? Math.max(0, Math.round(Number(data.wins))) : 0,
    losses: Number.isFinite(Number(data.losses)) ? Math.max(0, Math.round(Number(data.losses))) : 0,
    totalKOs: Number.isFinite(Number(data.totalKOs)) ? Math.max(0, Math.round(Number(data.totalKOs))) : 0,
    matchesPlayed: Number.isFinite(Number(data.matchesPlayed))
      ? Math.max(0, Math.round(Number(data.matchesPlayed)))
      : 0,
    favoriteFighter: sanitizeFighter(data.favoriteFighter),
    unlockedSkins: Array.isArray(data.unlockedSkins)
      ? data.unlockedSkins.filter((s): s is string => typeof s === 'string' && s.includes(':')).slice(0, 30)
      : [],
    equippedSkins: sanitizeEquippedSkinsMap(data.equippedSkins),
    unlockedEmotes,
    equippedEmotes,
    hudLayout: data.hudLayout ? sanitizeHudLayout(data.hudLayout) : undefined,
    matchHistory: parseMatchHistory(data.matchHistory),
    banned: Boolean(data.banned),
    createdAtMs: toMillis(data.createdAt),
    lastLoginMs: toMillis(data.lastLogin),
  };
}

const CLOUD_PROFILE_CACHE_KEY = 'sc3d_cloud_profile_v1';

export function loadCachedCloudProfile(expectedUid?: string): CloudUserProfile | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(CLOUD_PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudUserProfile;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    if (expectedUid && parsed.uid !== expectedUid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedCloudProfile(profile: CloudUserProfile | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (!profile) {
      window.localStorage.removeItem(CLOUD_PROFILE_CACHE_KEY);
      return;
    }
    window.localStorage.setItem(CLOUD_PROFILE_CACHE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function buildFallbackCloudProfile(user: User): CloudUserProfile {
  const cached = loadCachedCloudProfile(user.uid);
  if (cached) return { ...cached, onlineStatus: 'online', lastLoginMs: Date.now() };
  const resolvedEmail = user.email || user.providerData?.find((p) => p.email)?.email || '';
  const email = (resolvedEmail || `${user.uid}@koopal.local`).trim().slice(0, 160);
  return {
    uid: user.uid,
    email,
    displayName: sanitizeDisplayName(user.displayName, email),
    nameLocked: false,
    usernameKey: '',
    photoURL: (user.photoURL || '').slice(0, 512),
    role: 'player',
    onlineStatus: 'online',
    coins: GOOGLE_BONUS_COINS,
    googleBonusClaimed: true,
    wins: 0,
    losses: 0,
    totalKOs: 0,
    matchesPlayed: 0,
    favoriteFighter: 'prime',
    unlockedSkins: [],
    equippedSkins: {},
    unlockedEmotes: [...STARTER_EMOTE_IDS],
    equippedEmotes: [...DEFAULT_EQUIPPED_EMOTES],
    matchHistory: [],
    banned: false,
    createdAtMs: Date.now(),
    lastLoginMs: Date.now(),
  };
}

const inFlightUpsertByUid = new Map<string, Promise<CloudUserProfile>>();

export async function upsertCloudUserOnLogin(user: User): Promise<CloudUserProfile> {
  const existingPromise = inFlightUpsertByUid.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }
  const task = upsertCloudUserOnLoginImpl(user)
    .then((profile) => {
      saveCachedCloudProfile(profile);
      void syncLeaderboardEntry(profile, 'online', '');
      return profile;
    })
    .finally(() => {
      inFlightUpsertByUid.delete(user.uid);
    });
  inFlightUpsertByUid.set(user.uid, task);
  return task;
}

async function upsertCloudUserOnLoginImpl(user: User): Promise<CloudUserProfile> {
  if (!db) {
    throw new Error('Firebase Firestore is not configured.');
  }
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const resolvedEmail = user.email || user.providerData?.find((p) => p.email)?.email || '';
  const email = (resolvedEmail || `${user.uid}@koopal.local`).trim().slice(0, 160);
  const displayName = sanitizeDisplayName(user.displayName, email);
  const photoURL = (user.photoURL || '').slice(0, 512);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    const createPayload = {
      uid: user.uid,
      email,
      displayName,
      nameLocked: false,
      usernameKey: '',
      photoURL,
      role: 'player' as const,
      onlineStatus: 'online' as const,
      coins: GOOGLE_BONUS_COINS,
      googleBonusClaimed: true,
      wins: 0,
      losses: 0,
      totalKOs: 0,
      matchesPlayed: 0,
      favoriteFighter: 'prime' as FighterId,
      unlockedSkins: [] as string[],
      equippedSkins: {} as Partial<Record<FighterId, SkinId>>,
      unlockedEmotes: [...STARTER_EMOTE_IDS],
      equippedEmotes: [...DEFAULT_EQUIPPED_EMOTES],
      matchHistory: [],
      banned: false,
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp(),
    };
    try {
      await setDoc(ref, createPayload);
      const freshSnap = await getDoc(ref);
      return freshSnap.exists()
        ? normalizeCloudUserDoc(user.uid, freshSnap.data())
        : normalizeCloudUserDoc(user.uid, { ...createPayload, createdAt: Date.now(), lastLogin: Date.now() });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    const existingData = existingSnap.data();
    const needsBonus =
      !Boolean(existingData.banned) &&
      shouldGrantGoogleBonus({ googleBonusClaimed: Boolean(existingData.googleBonusClaimed) });
    const existingCoins = Number.isFinite(Number(existingData.coins))
      ? Math.max(0, Math.round(Number(existingData.coins)))
      : 0;
    // Never overwrite displayName here: locked names are immutable and unlocked accounts must pick their own name.
    const updatePayload: Record<string, unknown> = {
      photoURL,
      email,
      onlineStatus: 'online',
      lastLogin: serverTimestamp(),
    };
    if (needsBonus) {
      updatePayload.coins = existingCoins + GOOGLE_BONUS_COINS;
      updatePayload.googleBonusClaimed = true;
    }
    try {
      await updateDoc(ref, updatePayload);
      const freshSnap = await getDoc(ref);
      return freshSnap.exists()
        ? normalizeCloudUserDoc(user.uid, freshSnap.data())
        : normalizeCloudUserDoc(user.uid, existingData);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
}

export async function claimPermanentNameInCloud(
  profile: CloudUserProfile,
  desiredName: string
): Promise<CloudUserProfile> {
  if (profile.nameLocked) {
    throw new Error('Your permanent fighter name is already locked and cannot be changed.');
  }
  const check = validatePermanentName(desiredName);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid fighter name.');
  }
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid) {
    throw new Error('Please sign in with Google first.');
  }

  const userRef = doc(db, 'users', profile.uid);
  const unameRef = doc(db, 'usernames', check.usernameKey);
  const lbRef = doc(db, 'leaderboard', profile.uid);

  try {
    await runTransaction(db, async (tx) => {
      const [userSnap, unameSnap, lbSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(unameRef),
        tx.get(lbRef),
      ]);

      if (!userSnap.exists()) {
        throw new Error('Account profile not ready yet. Please try again.');
      }
      const userData = userSnap.data();
      if (userData.nameLocked === true) {
        throw new Error('Your permanent fighter name is already locked and cannot be changed.');
      }
      if (unameSnap.exists() && unameSnap.data().uid !== profile.uid) {
        throw new Error('That name is already taken! Try another name.');
      }

      const favFighter = sanitizeFighter(userData.favoriteFighter ?? profile.favoriteFighter);
      const cleanPhoto = String(userData.photoURL ?? profile.photoURL ?? '').slice(0, 512);

      tx.set(unameRef, {
        usernameKey: check.usernameKey,
        uid: profile.uid,
        displayName: check.cleaned,
        photoURL: cleanPhoto,
        favoriteFighter: favFighter,
        createdAt: serverTimestamp(),
      });

      tx.update(userRef, {
        displayName: check.cleaned,
        usernameKey: check.usernameKey,
        nameLocked: true,
        lastLogin: serverTimestamp(),
      });

      if (lbSnap.exists()) {
        tx.update(lbRef, {
          displayName: check.cleaned,
          onlineStatus: 'online',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(lbRef, {
          uid: profile.uid,
          displayName: check.cleaned,
          photoURL: cleanPhoto,
          wins: Math.max(0, Math.round(Number(userData.wins ?? profile.wins) || 0)),
          totalKOs: Math.max(0, Math.round(Number(userData.totalKOs ?? profile.totalKOs) || 0)),
          matchesPlayed: Math.max(0, Math.round(Number(userData.matchesPlayed ?? profile.matchesPlayed) || 0)),
          favoriteFighter: favFighter,
          onlineStatus: 'online',
          currentRoomCode: '',
          updatedAt: serverTimestamp(),
        });
      }
    });

    const updatedProfile: CloudUserProfile = {
      ...profile,
      displayName: check.cleaned,
      usernameKey: check.usernameKey,
      nameLocked: true,
      onlineStatus: 'online',
      lastLoginMs: Date.now(),
    };
    saveCachedCloudProfile(updatedProfile);
    return updatedProfile;
  } catch (err) {
    if (err instanceof Error && /already taken|already locked|invalid|not ready|sign in|name must/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `usernames/${check.usernameKey}`);
  }
}

export async function signInWithGoogleCloud(): Promise<CloudUserProfile> {
  if (!auth || !db) {
    throw new Error('Firebase configuration missing.');
  }
  await persistenceReadyPromise;
  await setPersistence(auth, browserLocalPersistence).catch(() => {});
  const cred = await signInWithPopup(auth, googleProvider);
  return upsertCloudUserOnLogin(cred.user);
}

export async function syncCloudPresence(
  uid: string,
  onlineStatus: OnlineStatus,
  favoriteFighter?: FighterId,
  profileForLeaderboard?: CloudUserProfile | null,
  currentRoomCode = ''
): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid) return;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    onlineStatus,
    lastLogin: serverTimestamp(),
  };
  if (favoriteFighter) {
    payload.favoriteFighter = sanitizeFighter(favoriteFighter);
  }
  try {
    await updateDoc(ref, payload);
    if (profileForLeaderboard) {
      void syncLeaderboardEntry(
        {
          ...profileForLeaderboard,
          onlineStatus,
          favoriteFighter: favoriteFighter ?? profileForLeaderboard.favoriteFighter,
        },
        onlineStatus,
        currentRoomCode
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function signOutCloudUser(uid?: string): Promise<void> {
  saveCachedCloudProfile(null);
  if (uid && db && auth?.currentUser?.uid === uid) {
    try {
      await updateDoc(doc(db, 'users', uid), {
        onlineStatus: 'offline',
        lastLogin: serverTimestamp(),
      });
    } catch {
      // ignore offline update failure during signOut
    }
    try {
      await updateDoc(doc(db, 'leaderboard', uid), {
        onlineStatus: 'offline',
        currentRoomCode: '',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore offline update failure during signOut
    }
  }
  if (auth) {
    await signOut(auth);
  }
}

export async function commitMatchResultToCloud(
  profile: CloudUserProfile,
  entry: CloudMatchHistoryEntry
): Promise<CloudUserProfile> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid) {
    return profile;
  }
  if (profile.banned) return profile;

  const nextHistory = [entry, ...profile.matchHistory].slice(0, MAX_MATCH_HISTORY);
  const fav = computeFavoriteFighterFromHistory(nextHistory, entry.fighterId);
  const earned = Math.max(0, Math.min(200, Math.round(entry.coinsEarned)));
  const kills = Math.max(0, Math.min(30, Math.round(entry.kills)));

  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      onlineStatus: 'online',
      coins: profile.coins + earned,
      wins: profile.wins + (entry.won ? 1 : 0),
      losses: profile.losses + (entry.won ? 0 : 1),
      totalKOs: profile.totalKOs + kills,
      matchesPlayed: profile.matchesPlayed + 1,
      favoriteFighter: fav,
      matchHistory: nextHistory,
      lastLogin: serverTimestamp(),
    });
    const updatedProfile: CloudUserProfile = {
      ...profile,
      onlineStatus: 'online',
      coins: profile.coins + earned,
      wins: profile.wins + (entry.won ? 1 : 0),
      losses: profile.losses + (entry.won ? 0 : 1),
      totalKOs: profile.totalKOs + kills,
      matchesPlayed: profile.matchesPlayed + 1,
      favoriteFighter: fav,
      matchHistory: nextHistory,
      lastLoginMs: Date.now(),
    };
    saveCachedCloudProfile(updatedProfile);
    void syncLeaderboardEntry(updatedProfile, 'online', '');
    return updatedProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function purchaseSkinInCloud(
  profile: CloudUserProfile,
  unlockKey: string,
  cost: number
): Promise<CloudUserProfile> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid) {
    return profile;
  }
  if (profile.banned || profile.coins < cost || profile.unlockedSkins.includes(unlockKey)) {
    return profile;
  }
  const nextCoins = profile.coins - cost;
  const nextUnlockedSkins = [...profile.unlockedSkins, unlockKey];
  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      coins: nextCoins,
      unlockedSkins: nextUnlockedSkins,
      lastLogin: serverTimestamp(),
    });
    return {
      ...profile,
      coins: nextCoins,
      unlockedSkins: nextUnlockedSkins,
      lastLoginMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function equipSkinInCloud(
  profile: CloudUserProfile,
  fighterId: FighterId,
  skinId: SkinId
): Promise<CloudUserProfile> {
  const nextEquipped: Partial<Record<FighterId, SkinId>> = {
    ...sanitizeEquippedSkinsMap(profile.equippedSkins),
    [fighterId]: skinId,
  };
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid || profile.banned) {
    return { ...profile, equippedSkins: nextEquipped };
  }
  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      equippedSkins: nextEquipped,
      lastLogin: serverTimestamp(),
    });
    return {
      ...profile,
      equippedSkins: nextEquipped,
      lastLoginMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveHudLayoutInCloud(
  profile: CloudUserProfile,
  layout: CustomHudLayout
): Promise<CloudUserProfile> {
  const cleanLayout = sanitizeHudLayout(layout);
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid || profile.banned) {
    return { ...profile, hudLayout: cleanLayout };
  }
  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      hudLayout: cleanLayout,
      lastLogin: serverTimestamp(),
    });
    return {
      ...profile,
      hudLayout: cleanLayout,
      lastLoginMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function purchaseEmoteInCloud(
  profile: CloudUserProfile,
  emoteId: EmoteId
): Promise<CloudUserProfile> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid || profile.banned) {
    return profile;
  }
  const res = purchaseEmote(profile.coins, profile.unlockedEmotes ?? STARTER_EMOTE_IDS, emoteId);
  if (!res.ok) return profile;
  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      coins: res.coins,
      unlockedEmotes: res.unlockedEmotes,
      lastLogin: serverTimestamp(),
    });
    return {
      ...profile,
      coins: res.coins,
      unlockedEmotes: res.unlockedEmotes,
      lastLoginMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function equipEmotesInCloud(
  profile: CloudUserProfile,
  equippedEmotes: readonly EmoteId[]
): Promise<CloudUserProfile> {
  const cleanUnlocked = sanitizeUnlockedEmotes(profile.unlockedEmotes);
  const cleanEquipped = sanitizeEquippedEmotes(equippedEmotes, cleanUnlocked);
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid || profile.banned) {
    return { ...profile, equippedEmotes: cleanEquipped };
  }
  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      equippedEmotes: cleanEquipped,
      lastLogin: serverTimestamp(),
    });
    return {
      ...profile,
      equippedEmotes: cleanEquipped,
      lastLoginMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeOwnCloudUser(
  uid: string,
  onProfile: (profile: CloudUserProfile) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db) return () => {};
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        onProfile(normalizeCloudUserDoc(snap.id, snap.data()));
      }
    },
    (err) => {
      console.warn(`Firestore listener warning (${path}):`, err);
      if (onError) onError(err);
    }
  );
}

export function subscribeAllUsersForAdmin(
  onUsers: (users: CloudUserProfile[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db) return () => {};
  const path = 'users';
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeCloudUserDoc(d.id, d.data()))
        .sort((a, b) => b.lastLoginMs - a.lastLoginMs);
      onUsers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function adminUpdateUserCoins(targetUid: string, nextCoins: number): Promise<void> {
  if (!db) return;
  const clamped = Math.max(0, Math.min(10000000, Math.round(nextCoins)));
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      coins: clamped,
      lastLogin: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminSetUserBanned(targetUid: string, banned: boolean): Promise<void> {
  if (!db) return;
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      banned,
      lastLogin: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminResetUserStats(targetUid: string): Promise<void> {
  if (!db) return;
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      coins: STARTING_COINS,
      wins: 0,
      losses: 0,
      totalKOs: 0,
      matchesPlayed: 0,
      favoriteFighter: 'prime',
      unlockedSkins: [],
      equippedSkins: {},
      unlockedEmotes: [...STARTER_EMOTE_IDS],
      equippedEmotes: [...DEFAULT_EQUIPPED_EMOTES],
      matchHistory: [],
      lastLogin: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeTutorialAndGrantCoins(
  profile: CloudUserProfile,
  rewardCoins = 5000
): Promise<CloudUserProfile> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid) {
    return profile;
  }
  if (profile.tutorialCompleted || profile.banned) return profile;
  const nextCoins = profile.coins + rewardCoins;
  const path = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      coins: nextCoins,
      tutorialCompleted: true,
      lastLogin: serverTimestamp(),
    });
    const updated: CloudUserProfile = {
      ...profile,
      coins: nextCoins,
      tutorialCompleted: true,
      lastLoginMs: Date.now(),
    };
    saveCachedCloudProfile(updated);
    void syncLeaderboardEntry(updated, 'online', '');
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    return profile;
  }
}

export async function adminUpdateUserStatsAndInventory(
  targetUid: string,
  updates: {
    wins?: number;
    losses?: number;
    totalKOs?: number;
    unlockedSkins?: string[];
    unlockedEmotes?: EmoteId[];
  }
): Promise<void> {
  if (!db) return;
  const path = `users/${targetUid}`;
  const payload: Record<string, unknown> = {
    lastLogin: serverTimestamp(),
  };
  if (updates.wins !== undefined) payload.wins = Math.max(0, Math.round(updates.wins));
  if (updates.losses !== undefined) payload.losses = Math.max(0, Math.round(updates.losses));
  if (updates.totalKOs !== undefined) payload.totalKOs = Math.max(0, Math.round(updates.totalKOs));
  if (updates.unlockedSkins !== undefined) payload.unlockedSkins = updates.unlockedSkins;
  if (updates.unlockedEmotes !== undefined) payload.unlockedEmotes = updates.unlockedEmotes;

  try {
    await updateDoc(doc(db, 'users', targetUid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
