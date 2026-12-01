import React, { useMemo, useState } from 'react';
import { Crown, LogIn, Medal, Search, Swords, Trophy, UserCheck, UserPlus, X } from 'lucide-react';
import type { LeaderboardEntry } from '../game/firebaseSocial.ts';
import { FIGHTER_BY_ID } from '../shared/gameData.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface LeaderboardModalProps {
  open: boolean;
  entries: LeaderboardEntry[];
  myUid?: string;
  friendUids: Set<string>;
  pendingOutgoingUids: Set<string>;
  isGoogleSignedIn: boolean;
  onAddFriend: (entry: LeaderboardEntry) => Promise<void> | void;
  onGoogleSignIn: () => void;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  open,
  entries,
  myUid,
  friendUids,
  pendingOutgoingUids,
  isGoogleSignedIn,
  onAddFriend,
  onGoogleSignIn,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .map((entry, idx) => ({ entry, rank: idx + 1 }))
      .filter(({ entry }) => {
        if (!q) return true;
        const fighterName = FIGHTER_BY_ID[entry.favoriteFighter]?.name.toLowerCase() ?? '';
        return entry.displayName.toLowerCase().includes(q) || fighterName.includes(q);
      });
  }, [entries, search]);

  if (!open) return null;

  const handleAdd = async (entry: LeaderboardEntry) => {
    setSendingUid(entry.uid);
    setFeedback(null);
    try {
      await onAddFriend(entry);
      soundEngine.play('uiSelect');
      setFeedback(`Friend request sent to ${entry.displayName}!`);
    } catch (err) {
      soundEngine.play('lockedError');
      setFeedback(err instanceof Error ? err.message : 'Unable to send friend request.');
    } finally {
      setSendingUid(null);
    }
  };

  return (
    <div
      data-testid="leaderboard-modal"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-[#f1f5f9] border border-slate-300 shadow-2xl overflow-hidden flex flex-col text-slate-900 animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400 border border-amber-500 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-slate-950" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-lg text-slate-950 leading-tight truncate">
                GLOBAL LEADERBOARD
              </h2>
              <p className="text-[10px] sm:text-xs text-slate-500 font-medium truncate">
                Ranked by Match Wins · Tiebreaker: Total KOs
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-leaderboard-btn"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex-1 min-w-[160px] flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white border border-slate-300 focus-within:border-amber-500">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fighters..."
              className="w-full min-w-0 bg-transparent text-xs text-slate-900 placeholder-slate-400 focus:outline-none"
            />
          </div>
          {feedback && (
            <div className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg">
              {feedback}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3.5 space-y-1.5">
          {!isGoogleSignedIn ? (
            <div className="rounded-xl bg-white border border-amber-300 p-5 text-center space-y-3">
              <Trophy className="w-8 h-8 text-amber-500 mx-auto" />
              <div className="font-display font-bold text-base text-slate-900">
                Sign in with Google to view Global Ranks
              </div>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Your Wins, KOs, and Leaderboard placement sync automatically to the cloud with a Google account.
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
          ) : filtered.length === 0 ? (
            <div className="rounded-xl bg-white border border-slate-200 p-6 text-center text-xs text-slate-500 font-semibold">
              No leaderboard entries found yet. Win a match to claim #1!
            </div>
          ) : (
            filtered.map(({ entry, rank }) => {
              const isMe = entry.uid === myUid;
              const isFriend = friendUids.has(entry.uid);
              const isPending = pendingOutgoingUids.has(entry.uid);
              const fSpec = FIGHTER_BY_ID[entry.favoriteFighter];
              const rankBadgeClass =
                rank === 1
                  ? 'bg-amber-400 text-slate-950 border-amber-600'
                  : rank === 2
                  ? 'bg-slate-300 text-slate-900 border-slate-400'
                  : rank === 3
                  ? 'bg-orange-300 text-slate-950 border-orange-500'
                  : 'bg-slate-100 text-slate-700 border-slate-300';

              return (
                <div
                  key={entry.uid}
                  data-testid={`leaderboard-row-${entry.uid}`}
                  className={`rounded-xl border px-2.5 py-2 sm:px-3 flex items-center justify-between gap-2 transition ${
                    isMe
                      ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400/50'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg border font-mono-num text-xs font-black flex items-center justify-center shrink-0 ${rankBadgeClass}`}
                    >
                      {rank === 1 ? <Crown className="w-3.5 h-3.5" /> : rank <= 3 ? <Medal className="w-3.5 h-3.5" /> : `#${rank}`}
                    </div>

                    {entry.photoURL ? (
                      <img
                        src={entry.photoURL}
                        alt={entry.displayName}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-slate-300 object-cover shrink-0"
                      />
                    ) : (
                      <div
                        className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-slate-300 font-display font-bold text-[11px] text-slate-950 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: fSpec?.color ?? '#38bdf8' }}
                      >
                        {entry.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-display font-bold text-xs sm:text-sm text-slate-950 truncate">
                          {entry.displayName}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-400 text-slate-950 text-[9px] font-display font-black uppercase shrink-0">
                            YOU
                          </span>
                        )}
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            entry.onlineStatus === 'in-match'
                              ? 'bg-amber-500'
                              : entry.onlineStatus === 'online'
                              ? 'bg-emerald-500'
                              : 'bg-slate-300'
                          }`}
                          title={entry.onlineStatus}
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-semibold">
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: fSpec?.color ?? '#38bdf8' }}
                        />
                        <span>{fSpec?.name ?? 'Prime'}</span>
                        <span>·</span>
                        <span className="font-mono-num">{entry.matchesPlayed}M</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right font-mono-num leading-tight">
                      <div className="text-xs sm:text-sm font-black text-amber-700">
                        {entry.wins}W
                      </div>
                      <div className="text-[10px] font-bold text-slate-600 flex items-center justify-end gap-0.5">
                        <Swords className="w-2.5 h-2.5 text-rose-500" />
                        <span>{entry.totalKOs} KO</span>
                      </div>
                    </div>

                    {!isMe && (
                      isFriend ? (
                        <span className="min-h-[30px] px-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-700 text-[10px] font-display font-bold flex items-center gap-1">
                          <UserCheck className="w-3 h-3" />
                          <span className="hidden sm:inline">Friend</span>
                        </span>
                      ) : isPending ? (
                        <span className="min-h-[30px] px-2 rounded-lg bg-slate-100 border border-slate-300 text-slate-600 text-[10px] font-display font-bold flex items-center">
                          Sent
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={sendingUid === entry.uid}
                          onClick={() => void handleAdd(entry)}
                          className="min-h-[30px] px-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[10px] font-display font-bold flex items-center gap-1 cursor-pointer"
                          title="Add Friend"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span className="hidden sm:inline">Add</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
