import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../firebase.ts';
import type { FighterId, GameModeId } from '../shared/gameData.ts';
import { toUsernameLookupKey, type CloudUserProfile, type OnlineStatus } from './userLogic.ts';

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  photoURL: string;
  wins: number;
  totalKOs: number;
  matchesPlayed: number;
  favoriteFighter: FighterId;
  onlineStatus: OnlineStatus;
  currentRoomCode: string;
  updatedAtMs: number;
}

export interface FriendRecord {
  friendUid: string;
  displayName: string;
  photoURL: string;
  favoriteFighter: FighterId;
  createdAtMs: number;
}

export interface FriendRequestRecord {
  requestId: string;
  fromUid: string;
  fromName: string;
  fromPhotoURL: string;
  toUid: string;
  toName: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RoomInviteRecord {
  inviteId: string;
  kind: 'invite' | 'join_request';
  fromUid: string;
  fromName: string;
  fromPhotoURL: string;
  toUid: string;
  toName: string;
  roomCode: string;
  gameMode: GameModeId;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  createdAtMs: number;
  updatedAtMs: number;
}

const VALID_FIGHTERS: FighterId[] = ['marjohn', 'prime', 'damen', 'khen', 'jm'];
const VALID_MODES: GameModeId[] = [
  'classic',
  'raid_boss',
  'koth',
  'squad_clash',
  'sudden_death',
  'gun_supply_havoc',
];

function sanitizeFighter(f: unknown): FighterId {
  return VALID_FIGHTERS.includes(f as FighterId) ? (f as FighterId) : 'prime';
}

function sanitizeMode(m: unknown): GameModeId {
  return VALID_MODES.includes(m as GameModeId) ? (m as GameModeId) : 'classic';
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function cleanName(raw: string | null | undefined, fallback = 'Fighter'): string {
  const s = (raw || fallback).trim().replace(/\s+/g, ' ');
  return (s || fallback).slice(0, 64);
}

export function sortLeaderboardEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort(
    (a, b) =>
      b.wins - a.wins ||
      b.totalKOs - a.totalKOs ||
      b.matchesPlayed - a.matchesPlayed ||
      a.displayName.localeCompare(b.displayName)
  );
}

export function normalizeLeaderboardEntry(id: string, data: Record<string, unknown>): LeaderboardEntry {
  const statusRaw = String(data.onlineStatus || 'offline');
  const onlineStatus: OnlineStatus =
    statusRaw === 'online' || statusRaw === 'in-match' || statusRaw === 'offline'
      ? statusRaw
      : 'offline';
  return {
    uid: String(data.uid || id).slice(0, 128),
    displayName: cleanName(typeof data.displayName === 'string' ? data.displayName : null),
    photoURL: String(data.photoURL || '').slice(0, 512),
    wins: Number.isFinite(Number(data.wins)) ? Math.max(0, Math.round(Number(data.wins))) : 0,
    totalKOs: Number.isFinite(Number(data.totalKOs)) ? Math.max(0, Math.round(Number(data.totalKOs))) : 0,
    matchesPlayed: Number.isFinite(Number(data.matchesPlayed))
      ? Math.max(0, Math.round(Number(data.matchesPlayed)))
      : 0,
    favoriteFighter: sanitizeFighter(data.favoriteFighter),
    onlineStatus,
    currentRoomCode: String(data.currentRoomCode || '').slice(0, 16).toUpperCase(),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function syncLeaderboardEntry(
  profile: CloudUserProfile,
  onlineStatus: OnlineStatus,
  currentRoomCode = ''
): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== profile.uid) return;
  const path = `leaderboard/${profile.uid}`;
  const ref = doc(db, 'leaderboard', profile.uid);
  const cleanRoom = (currentRoomCode || '').trim().toUpperCase().slice(0, 16);
  const payload = {
    uid: profile.uid,
    displayName: cleanName(profile.displayName),
    photoURL: (profile.photoURL || '').slice(0, 512),
    wins: Math.max(0, Math.min(1000000, Math.round(profile.wins))),
    totalKOs: Math.max(0, Math.min(10000000, Math.round(profile.totalKOs))),
    matchesPlayed: Math.max(0, Math.min(2000000, Math.round(profile.matchesPlayed))),
    favoriteFighter: sanitizeFighter(profile.favoriteFighter),
    onlineStatus,
    currentRoomCode: cleanRoom,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(ref, payload);
  } catch (err) {
    console.warn(`Leaderboard sync warning (${path}):`, err);
  }
}

export function subscribeLeaderboard(
  onEntries: (entries: LeaderboardEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db || !auth?.currentUser) return () => {};
  const q = query(
    collection(db, 'leaderboard'),
    where('wins', '>=', 0),
    orderBy('wins', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => normalizeLeaderboardEntry(d.id, d.data()));
      onEntries(sortLeaderboardEntries(list));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'leaderboard');
      } catch (wrapped) {
        if (onError) onError(wrapped);
      }
    }
  );
}

export function subscribeFriends(
  uid: string,
  onFriends: (friends: FriendRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid) return () => {};
  const path = `users/${uid}/friends`;
  return onSnapshot(
    collection(db, 'users', uid, 'friends'),
    (snap) => {
      const list: FriendRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          friendUid: String(data.friendUid || d.id).slice(0, 128),
          displayName: cleanName(typeof data.displayName === 'string' ? data.displayName : null),
          photoURL: String(data.photoURL || '').slice(0, 512),
          favoriteFighter: sanitizeFighter(data.favoriteFighter),
          createdAtMs: toMillis(data.createdAt),
        };
      });
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      onFriends(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped);
      }
    }
  );
}

export function subscribeFriendRequests(
  uid: string,
  onChange: (incoming: FriendRequestRecord[], outgoing: FriendRequestRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid) return () => {};
  let incomingList: FriendRequestRecord[] = [];
  let outgoingList: FriendRequestRecord[] = [];

  const emit = () => {
    onChange(
      incomingList.filter((r) => r.status === 'pending'),
      outgoingList.filter((r) => r.status === 'pending')
    );
  };

  const toRec = (id: string, data: Record<string, unknown>): FriendRequestRecord => ({
    requestId: String(data.requestId || id),
    fromUid: String(data.fromUid || ''),
    fromName: cleanName(typeof data.fromName === 'string' ? data.fromName : null),
    fromPhotoURL: String(data.fromPhotoURL || '').slice(0, 512),
    toUid: String(data.toUid || ''),
    toName: cleanName(typeof data.toName === 'string' ? data.toName : null),
    status: data.status === 'accepted' || data.status === 'declined' ? data.status : 'pending',
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  });

  const unsubIn = onSnapshot(
    query(collection(db, 'friendRequests'), where('toUid', '==', uid)),
    (snap) => {
      incomingList = snap.docs.map((d) => toRec(d.id, d.data()));
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'friendRequests');
      } catch (wrapped) {
        if (onError) onError(wrapped);
      }
    }
  );

  const unsubOut = onSnapshot(
    query(collection(db, 'friendRequests'), where('fromUid', '==', uid)),
    (snap) => {
      outgoingList = snap.docs.map((d) => toRec(d.id, d.data()));
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'friendRequests');
      } catch (wrapped) {
        if (onError) onError(wrapped);
      }
    }
  );

  return () => {
    unsubIn();
    unsubOut();
  };
}

export async function lookupPlayerByPermanentName(
  rawName: string,
  leaderboardEntries: readonly LeaderboardEntry[] = []
): Promise<{ uid: string; displayName: string; photoURL: string; favoriteFighter: FighterId } | null> {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  const key = toUsernameLookupKey(trimmed);

  // 1. Primary lookup: canonical /usernames/{usernameKey} directory
  if (key.length >= 2 && db && auth?.currentUser) {
    const path = `usernames/${key}`;
    try {
      const snap = await getDoc(doc(db, 'usernames', key));
      if (snap.exists()) {
        const d = snap.data();
        return {
          uid: String(d.uid || ''),
          displayName: cleanName(typeof d.displayName === 'string' ? d.displayName : trimmed),
          photoURL: String(d.photoURL || '').slice(0, 512),
          favoriteFighter: sanitizeFighter(d.favoriteFighter),
        };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  // 2. Fallback lookup against live leaderboard displayName (case-insensitive)
  const lower = trimmed.toLowerCase();
  const lbMatch = leaderboardEntries.find(
    (entry) =>
      entry.displayName.trim().toLowerCase() === lower ||
      (key.length >= 2 && toUsernameLookupKey(entry.displayName) === key)
  );
  if (lbMatch) {
    return {
      uid: lbMatch.uid,
      displayName: lbMatch.displayName,
      photoURL: lbMatch.photoURL,
      favoriteFighter: lbMatch.favoriteFighter,
    };
  }

  return null;
}

export async function sendFriendRequest(
  myProfile: CloudUserProfile,
  target: { uid: string; displayName: string }
): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myProfile.uid) {
    throw new Error('Sign in with Google to add friends.');
  }
  const targetUid = target.uid.trim();
  if (!targetUid || targetUid === myProfile.uid) {
    throw new Error('Cannot add yourself as a friend.');
  }
  const requestId = `${myProfile.uid}_${targetUid}`;
  const path = `friendRequests/${requestId}`;
  const ref = doc(db, 'friendRequests', requestId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const st = existingSnap.data().status;
      if (st === 'pending') {
        throw new Error('Friend request already pending.');
      }
      if (st === 'accepted') {
        throw new Error('Already friends with this player.');
      }
      await updateDoc(ref, {
        status: 'pending',
        fromName: cleanName(myProfile.displayName),
        fromPhotoURL: (myProfile.photoURL || '').slice(0, 512),
        toName: cleanName(target.displayName),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await setDoc(ref, {
      requestId,
      fromUid: myProfile.uid,
      fromName: cleanName(myProfile.displayName),
      fromPhotoURL: (myProfile.photoURL || '').slice(0, 512),
      toUid: targetUid,
      toName: cleanName(target.displayName),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && /already|cannot/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function respondToFriendRequest(
  myProfile: CloudUserProfile,
  req: FriendRequestRecord,
  accept: boolean,
  senderFighter: FighterId = 'prime'
): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myProfile.uid) return;
  const reqRef = doc(db, 'friendRequests', req.requestId);
  const path = `friendRequests/${req.requestId}`;
  try {
    if (!accept) {
      await updateDoc(reqRef, {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', myProfile.uid, 'friends', req.fromUid), {
      friendUid: req.fromUid,
      displayName: cleanName(req.fromName),
      photoURL: (req.fromPhotoURL || '').slice(0, 512),
      favoriteFighter: sanitizeFighter(senderFighter),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', req.fromUid, 'friends', myProfile.uid), {
      friendUid: myProfile.uid,
      displayName: cleanName(myProfile.displayName),
      photoURL: (myProfile.photoURL || '').slice(0, 512),
      favoriteFighter: sanitizeFighter(myProfile.favoriteFighter),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeFriendInCloud(myUid: string, friendUid: string): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myUid) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', myUid, 'friends', friendUid));
    batch.delete(doc(db, 'users', friendUid, 'friends', myUid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/friends/${friendUid}`);
  }
}

export function subscribeRoomInvites(
  uid: string,
  onInvites: (incoming: RoomInviteRecord[], outgoingAccepted: RoomInviteRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid) return () => {};
  let incomingDocs: RoomInviteRecord[] = [];
  let outgoingDocs: RoomInviteRecord[] = [];

  const toRec = (id: string, data: Record<string, unknown>): RoomInviteRecord => ({
    inviteId: String(data.inviteId || id),
    kind: data.kind === 'join_request' ? 'join_request' : 'invite',
    fromUid: String(data.fromUid || ''),
    fromName: cleanName(typeof data.fromName === 'string' ? data.fromName : null),
    fromPhotoURL: String(data.fromPhotoURL || '').slice(0, 512),
    toUid: String(data.toUid || ''),
    toName: cleanName(typeof data.toName === 'string' ? data.toName : null),
    roomCode: String(data.roomCode || '').slice(0, 16).toUpperCase(),
    gameMode: sanitizeMode(data.gameMode),
    status:
      data.status === 'accepted' || data.status === 'declined' || data.status === 'expired'
        ? data.status
        : 'pending',
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  });

  const emit = () => {
    const now = Date.now();
    const freshThreshold = now - 5 * 60 * 1000;
    const incomingPending = incomingDocs
      .filter((i) => i.status === 'pending' && i.createdAtMs >= freshThreshold)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const acceptedJoinReqs = outgoingDocs
      .filter(
        (i) =>
          i.kind === 'join_request' &&
          i.status === 'accepted' &&
          i.roomCode.length >= 4 &&
          i.updatedAtMs >= freshThreshold
      )
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    onInvites(incomingPending, acceptedJoinReqs);
  };

  const unsubIn = onSnapshot(
    query(collection(db, 'roomInvites'), where('toUid', '==', uid)),
    (snap) => {
      incomingDocs = snap.docs.map((d) => toRec(d.id, d.data()));
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'roomInvites');
      } catch (wrapped) {
        if (onError) onError(wrapped);
      }
    }
  );

  const unsubOut = onSnapshot(
    query(collection(db, 'roomInvites'), where('fromUid', '==', uid)),
    (snap) => {
      outgoingDocs = snap.docs.map((d) => toRec(d.id, d.data()));
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'roomInvites');
      } catch (wrapped) {
        if (onError) onError(wrapped);
      }
    }
  );

  return () => {
    unsubIn();
    unsubOut();
  };
}

export async function sendRoomInviteOrJoinRequest(params: {
  myProfile: CloudUserProfile;
  target: { uid: string; displayName: string };
  kind: 'invite' | 'join_request';
  roomCode: string;
  gameMode: GameModeId;
}): Promise<void> {
  const { myProfile, target, kind, roomCode, gameMode } = params;
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myProfile.uid) {
    throw new Error('Sign in with Google first.');
  }
  const cleanCode = (roomCode || '').trim().toUpperCase().slice(0, 16);
  if (kind === 'invite' && cleanCode.length < 4) {
    throw new Error('Create or join a multiplayer room first before inviting.');
  }
  const inviteId = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `roomInvites/${inviteId}`;
  try {
    await setDoc(doc(db, 'roomInvites', inviteId), {
      inviteId,
      kind,
      fromUid: myProfile.uid,
      fromName: cleanName(myProfile.displayName),
      fromPhotoURL: (myProfile.photoURL || '').slice(0, 512),
      toUid: target.uid,
      toName: cleanName(target.displayName),
      roomCode: cleanCode,
      gameMode: sanitizeMode(gameMode),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function respondToRoomInvite(
  invite: RoomInviteRecord,
  accept: boolean,
  resolvedRoomCode?: string,
  resolvedGameMode?: GameModeId
): Promise<void> {
  if (!db || !auth?.currentUser) return;
  const path = `roomInvites/${invite.inviteId}`;
  try {
    await updateDoc(doc(db, 'roomInvites', invite.inviteId), {
      status: accept ? 'accepted' : 'declined',
      roomCode: (resolvedRoomCode ?? invite.roomCode).trim().toUpperCase().slice(0, 16),
      gameMode: sanitizeMode(resolvedGameMode ?? invite.gameMode),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function dismissAcceptedJoinRequest(inviteId: string): Promise<void> {
  if (!db || !auth?.currentUser) return;
  try {
    await deleteDoc(doc(db, 'roomInvites', inviteId));
  } catch {
    // non-fatal cleanup
  }
}
