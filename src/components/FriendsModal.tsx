import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  DoorOpen,
  LogIn,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { CloudUserProfile } from '../game/firebaseUsers.ts';
import type {
  FriendRecord,
  FriendRequestRecord,
  LeaderboardEntry,
} from '../game/firebaseSocial.ts';
import { FIGHTER_BY_ID, type FighterId, type GameModeId, type RoomState } from '../shared/gameData.ts';
import { MAX_PERMANENT_NAME_LENGTH } from '../game/userLogic.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface FriendsModalProps {
  open: boolean;
  myProfile: CloudUserProfile | null;
  friends: FriendRecord[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  leaderboardEntries: LeaderboardEntry[];
  currentRoom: RoomState | null;
  selectedMode: GameModeId;
  isGoogleSignedIn: boolean;
  onGoogleSignIn: () => void;
  onSendFriendRequest: (target: { uid: string; displayName: string }) => Promise<void>;
  onAddFriendByName: (nameInput: string) => Promise<string>;
  onRespondFriendRequest: (
    req: FriendRequestRecord,
    accept: boolean,
    senderFighter?: FighterId
  ) => Promise<void>;
  onRemoveFriend: (friendUid: string) => Promise<void>;
  onInviteFriend: (friend: FriendRecord, liveInfo?: LeaderboardEntry) => Promise<void>;
  onAskToJoinFriend: (friend: FriendRecord, liveInfo?: LeaderboardEntry) => Promise<void>;
  onClose: () => void;
}

type FriendsTab = 'friends' | 'requests' | 'find';

export const FriendsModal: React.FC<FriendsModalProps> = ({
  open,
  myProfile,
  friends,
  incomingRequests,
  outgoingRequests,
  leaderboardEntries,
  currentRoom,
  isGoogleSignedIn,
  onGoogleSignIn,
  onSendFriendRequest,
  onAddFriendByName,
  onRespondFriendRequest,
  onRemoveFriend,
  onInviteFriend,
  onAskToJoinFriend,
  onClose,
}) => {
  const [tab, setTab] = useState<FriendsTab>('friends');
  const [search, setSearch] = useState('');
  const [friendNameInput, setFriendNameInput] = useState('');
  const [copiedTag, setCopiedTag] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const entryByUid = useMemo(() => {
    const map = new Map<string, LeaderboardEntry>();
    for (const e of leaderboardEntries) {
      map.set(e.uid, e);
    }
    return map;
  }, [leaderboardEntries]);

  const friendUids = useMemo(() => new Set(friends.map((f) => f.friendUid)), [friends]);
  const pendingOutgoingUids = useMemo(
    () => new Set(outgoingRequests.map((r) => r.toUid)),
    [outgoingRequests]
  );

  const searchablePlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaderboardEntries.filter((e) => {
      if (e.uid === myProfile?.uid) return false;
      if (!q) return true;
      return (
        e.displayName.toLowerCase().includes(q) ||
        e.uid.toLowerCase().includes(q)
      );
    });
  }, [leaderboardEntries, myProfile?.uid, search]);

  if (!open) return null;

  const copyMyTag = async () => {
    if (!myProfile?.displayName) return;
    try {
      await navigator.clipboard.writeText(myProfile.displayName);
      soundEngine.play('uiClick');
      setCopiedTag(true);
      setTimeout(() => setCopiedTag(false), 1800);
    } catch {
      setCopiedTag(false);
    }
  };

  const runAction = async (
    key: string,
    fn: () => Promise<string | void>,
    successText: string
  ) => {
    setBusyKey(key);
    setNotice(null);
    try {
      const resultText = await fn();
      soundEngine.play('uiSelect');
      setNotice({ kind: 'ok', text: typeof resultText === 'string' && resultText ? resultText : successText });
    } catch (err) {
      soundEngine.play('lockedError');
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = friendNameInput.trim();
    if (!clean) return;
    void runAction(
      `byname-${clean}`,
      async () => {
        const resolvedName = await onAddFriendByName(clean);
        setFriendNameInput('');
        return `Friend request sent to ${resolvedName}!`;
      },
      'Friend request sent!'
    );
  };

  return (
    <div
      data-testid="friends-modal"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-[#f1f5f9] border border-slate-300 shadow-2xl overflow-hidden flex flex-col text-slate-900 animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500 border border-sky-600 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-lg text-slate-950 leading-tight truncate">
                FRIENDS &amp; SQUAD INVITES
              </h2>
              <p className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
                Invite friends to matches or ask to join their room
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-friends-btn"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isGoogleSignedIn && myProfile && (
          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTab('friends')}
                className={`min-h-[30px] px-2.5 rounded-lg border text-xs font-display font-bold cursor-pointer ${
                  tab === 'friends'
                    ? 'bg-slate-900 text-white border-slate-950'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Friends ({friends.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('requests')}
                className={`min-h-[30px] px-2.5 rounded-lg border text-xs font-display font-bold cursor-pointer flex items-center gap-1 ${
                  tab === 'requests'
                    ? 'bg-slate-900 text-white border-slate-950'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <span>Requests</span>
                {incomingRequests.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-mono-num">
                    {incomingRequests.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('find')}
                className={`min-h-[30px] px-2.5 rounded-lg border text-xs font-display font-bold cursor-pointer ${
                  tab === 'find'
                    ? 'bg-slate-900 text-white border-slate-950'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Add Players
              </button>
            </div>

            <button
              type="button"
              onClick={copyMyTag}
              className="min-h-[28px] max-w-[180px] px-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[10px] font-display font-bold text-slate-800 flex items-center gap-1 cursor-pointer"
              title="Copy your permanent fighter name so friends can type it to add you"
            >
              {copiedTag ? <Check className="w-3 h-3 text-emerald-600 shrink-0" /> : <Copy className="w-3 h-3 text-sky-600 shrink-0" />}
              <span className="truncate">{copiedTag ? 'Name Copied!' : `Name: ${myProfile.displayName}`}</span>
            </button>
          </div>
        )}

        {notice && (
          <div
            className={`mx-3.5 mt-2 rounded-lg border px-3 py-1.5 text-xs font-semibold shrink-0 ${
              notice.kind === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-rose-50 border-rose-300 text-rose-700'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2">
          {!isGoogleSignedIn ? (
            <div className="rounded-xl bg-white border border-sky-300 p-5 text-center space-y-3">
              <Users className="w-8 h-8 text-sky-500 mx-auto" />
              <div className="font-display font-bold text-base text-slate-900">
                Sign in with Google for Friends &amp; Invites
              </div>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Add friends, see who is online or in a match, send match invites, and ask to join rooms in real time.
              </p>
              <button
                type="button"
                onClick={onGoogleSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-500 text-slate-950 font-display font-bold text-xs cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : tab === 'friends' ? (
            friends.length === 0 ? (
              <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 text-center space-y-2.5">
                <div className="text-sm font-display font-bold text-slate-800">
                  No friends added yet
                </div>
                <p className="text-xs text-slate-500">
                  Type a friend&apos;s permanent name below to send a Friend Request right away.
                </p>
                <form
                  onSubmit={handleNameSubmit}
                  className="flex items-center gap-1.5 max-w-sm mx-auto rounded-xl bg-slate-50 border border-slate-300 p-1.5"
                >
                  <input
                    type="text"
                    maxLength={MAX_PERMANENT_NAME_LENGTH}
                    value={friendNameInput}
                    onChange={(e) => setFriendNameInput(e.target.value.slice(0, MAX_PERMANENT_NAME_LENGTH))}
                    placeholder="Type friend's permanent name..."
                    className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={!friendNameInput.trim() || busyKey?.startsWith('byname-')}
                    className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white font-display font-bold text-xs cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => setTab('find')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-display font-bold text-xs cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Browse Players</span>
                </button>
              </div>
            ) : (
              friends.map((f) => {
                const live = entryByUid.get(f.friendUid);
                const status = live?.onlineStatus ?? 'offline';
                const fSpec = FIGHTER_BY_ID[live?.favoriteFighter ?? f.favoriteFighter];
                const roomLabel = live?.currentRoomCode ? ` · #${live.currentRoomCode}` : '';
                const inviteBusy = busyKey === `inv-${f.friendUid}`;
                const joinBusy = busyKey === `join-${f.friendUid}`;
                return (
                  <div
                    key={f.friendUid}
                    data-testid={`friend-row-${f.friendUid}`}
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {f.photoURL ? (
                        <img
                          src={f.photoURL}
                          alt={f.displayName}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg border border-slate-300 object-cover shrink-0"
                        />
                      ) : (
                        <div
                          className="w-8 h-8 rounded-lg border border-slate-300 font-display font-bold text-xs text-slate-950 flex items-center justify-center shrink-0"
                          style={{ backgroundColor: fSpec?.color ?? '#38bdf8' }}
                        >
                          {f.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-display font-bold text-xs sm:text-sm text-slate-950 truncate">
                          {f.displayName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              status === 'in-match'
                                ? 'bg-amber-500'
                                : status === 'online'
                                ? 'bg-emerald-500'
                                : 'bg-slate-300'
                            }`}
                          />
                          <span
                            className={
                              status === 'in-match'
                                ? 'text-amber-700'
                                : status === 'online'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }
                          >
                            {status === 'in-match'
                              ? `In Match${roomLabel}`
                              : status === 'online'
                              ? `Online${roomLabel}`
                              : 'Offline'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={inviteBusy}
                        onClick={() =>
                          void runAction(
                            `inv-${f.friendUid}`,
                            () => onInviteFriend(f, live),
                            currentRoom && !currentRoom.isSoloPractice && !currentRoom.isTrainingMode
                              ? `Invited ${f.displayName} to Room ${currentRoom.roomCode}!`
                              : `Created room & invited ${f.displayName}!`
                          )
                        }
                        className="min-h-[32px] px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-500 text-slate-950 font-display font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Invite</span>
                      </button>

                      <button
                        type="button"
                        disabled={joinBusy}
                        onClick={() =>
                          void runAction(
                            `join-${f.friendUid}`,
                            () => onAskToJoinFriend(f, live),
                            `Sent join request to ${f.displayName}!`
                          )
                        }
                        className="min-h-[32px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-display font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <DoorOpen className="w-3 h-3" />
                        <span>Ask to Join</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyKey === `rem-${f.friendUid}`}
                        onClick={() =>
                          void runAction(
                            `rem-${f.friendUid}`,
                            () => onRemoveFriend(f.friendUid),
                            `Removed ${f.displayName} from friends.`
                          )
                        }
                        title="Remove Friend"
                        className="min-h-[32px] w-8 rounded-lg bg-slate-100 hover:bg-rose-50 border border-slate-300 text-slate-600 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : tab === 'requests' ? (
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Incoming Requests ({incomingRequests.length})
                </div>
                {incomingRequests.length === 0 ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-4 text-center text-xs text-slate-500">
                    No pending friend requests.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {incomingRequests.map((req) => {
                      const senderFighter = entryByUid.get(req.fromUid)?.favoriteFighter ?? 'prime';
                      return (
                        <div
                          key={req.requestId}
                          className="rounded-xl bg-white border border-amber-300 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-display font-bold text-xs sm:text-sm text-slate-950 truncate">
                              {req.fromName}
                            </div>
                            <div className="text-[10px] text-slate-500">Wants to be friends</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyKey === `acc-${req.requestId}`}
                              onClick={() =>
                                void runAction(
                                  `acc-${req.requestId}`,
                                  () => onRespondFriendRequest(req, true, senderFighter),
                                  `You and ${req.fromName} are now friends!`
                                )
                              }
                              className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white font-display font-bold text-[11px] cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `dec-${req.requestId}`}
                              onClick={() =>
                                void runAction(
                                  `dec-${req.requestId}`,
                                  () => onRespondFriendRequest(req, false),
                                  'Request declined.'
                                )
                              }
                              className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-display font-bold text-[11px] cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {outgoingRequests.length > 0 && (
                <div>
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Sent Requests ({outgoingRequests.length})
                  </div>
                  <div className="space-y-1">
                    {outgoingRequests.map((req) => (
                      <div
                        key={req.requestId}
                        className="rounded-xl bg-white/80 border border-slate-200 px-3 py-1.5 flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold text-slate-800">{req.toName}</span>
                        <span className="text-[10px] font-mono-num text-amber-700 font-bold">PENDING</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <form
                onSubmit={handleNameSubmit}
                className="flex items-center gap-1.5 rounded-xl bg-white border border-slate-300 p-2"
              >
                <input
                  type="text"
                  data-testid="add-friend-by-name-input"
                  maxLength={MAX_PERMANENT_NAME_LENGTH}
                  value={friendNameInput}
                  onChange={(e) => setFriendNameInput(e.target.value.slice(0, MAX_PERMANENT_NAME_LENGTH))}
                  placeholder="Type friend's permanent name (max 20)..."
                  className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  data-testid="add-friend-by-name-btn"
                  disabled={!friendNameInput.trim() || busyKey?.startsWith('byname-')}
                  className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white font-display font-bold text-xs cursor-pointer shrink-0 flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Friend</span>
                </button>
              </form>

              <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-white border border-slate-300 focus-within:border-amber-500">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search active players by name..."
                  className="w-full min-w-0 bg-transparent text-xs text-slate-900 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                {searchablePlayers.map((entry) => {
                  const isFriend = friendUids.has(entry.uid);
                  const isPending = pendingOutgoingUids.has(entry.uid);
                  const fSpec = FIGHTER_BY_ID[entry.favoriteFighter];
                  return (
                    <div
                      key={entry.uid}
                      className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-7 h-7 rounded-lg border border-slate-300 font-display font-bold text-[10px] text-slate-950 flex items-center justify-center shrink-0"
                          style={{ backgroundColor: fSpec?.color ?? '#38bdf8' }}
                        >
                          {entry.displayName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display font-bold text-xs text-slate-950 truncate">
                            {entry.displayName}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num">
                            {entry.wins}W · {entry.totalKOs} KO
                          </div>
                        </div>
                      </div>

                      {isFriend ? (
                        <span className="min-h-[30px] px-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-700 text-[10px] font-display font-bold flex items-center gap-1">
                          <UserCheck className="w-3 h-3" />
                          <span>Friend</span>
                        </span>
                      ) : isPending ? (
                        <span className="min-h-[30px] px-2 rounded-lg bg-slate-100 border border-slate-300 text-slate-600 text-[10px] font-display font-bold flex items-center">
                          Pending
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyKey === `add-${entry.uid}`}
                          onClick={() =>
                            void runAction(
                              `add-${entry.uid}`,
                              () => onSendFriendRequest({ uid: entry.uid, displayName: entry.displayName }),
                              `Friend request sent to ${entry.displayName}!`
                            )
                          }
                          className="min-h-[30px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
