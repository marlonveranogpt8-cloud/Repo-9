import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Ban,
  CheckCircle2,
  Coins,
  Gamepad2,
  History,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Sparkles,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { FIGHTER_BY_ID, MAP_BY_ID, SKIN_ORDER, SKIN_LABELS } from '../shared/gameData.ts';
import { STARTER_EMOTE_IDS, EMOTE_BY_ID } from '../shared/emotes.ts';
import {
  CloudUserProfile,
  adminResetUserStats,
  adminSetUserBanned,
  adminUpdateUserCoins,
  adminUpdateUserStatsAndInventory,
  isAdminEmail,
  subscribeAllUsersForAdmin,
} from '../game/firebaseUsers.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface AdminMonitorModalProps {
  open: boolean;
  currentUserEmail: string | null | undefined;
  onClose: () => void;
}

type AdminTab = 'players' | 'registry';

function formatTs(ms: number): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export const AdminMonitorModal: React.FC<AdminMonitorModalProps> = ({
  open,
  currentUserEmail,
  onClose,
}) => {
  const authorized = isAdminEmail(currentUserEmail);
  const [users, setUsers] = useState<CloudUserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'online' | 'in-match' | 'offline' | 'banned'>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('players');
  const [coinDeltaInput, setCoinDeltaInput] = useState('1000');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'inspector'>('list');

  useEffect(() => {
    if (!open || !authorized) return;
    setLoadErr(null);
    const unsub = subscribeAllUsersForAdmin(
      (list) => {
        setUsers(list);
        if (!selectedUid && list.length > 0) {
          setSelectedUid(list[0].uid);
        }
      },
      (err) => {
        const raw = err instanceof Error ? err.message : 'Unable to fetch Firestore player registry.';
        if (raw.startsWith('{')) {
          try {
            const parsed = JSON.parse(raw) as { error?: string };
            setLoadErr(parsed?.error || raw);
            return;
          } catch {
            // fall through
          }
        }
        setLoadErr(raw);
      }
    );
    return () => unsub();
  }, [open, authorized]);

  const now = Date.now();
  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const activeOnline =
        !u.banned &&
        u.onlineStatus !== 'offline' &&
        (!u.lastInteractionMs || now - u.lastInteractionMs <= 45000);
      const inMatch = activeOnline && u.onlineStatus === 'in-match';
      const onlineOnly = activeOnline && !inMatch;
      const offlineOnly = !activeOnline && !u.banned;

      if (filter === 'banned' && !u.banned) return false;
      if (filter === 'online' && !onlineOnly) return false;
      if (filter === 'in-match' && !inMatch) return false;
      if (filter === 'offline' && !offlineOnly) return false;

      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, search, filter, now]);

  const selectedUser = useMemo(
    () => users.find((u) => u.uid === selectedUid) ?? filteredUsers[0] ?? null,
    [users, selectedUid, filteredUsers]
  );

  if (!open || !authorized) return null;

  const onlineCount = users.filter(
    (u) => !u.banned && u.onlineStatus !== 'offline' && (!u.lastInteractionMs || now - u.lastInteractionMs <= 45000)
  ).length;
  const inMatchCount = users.filter(
    (u) =>
      !u.banned &&
      u.onlineStatus === 'in-match' &&
      (!u.lastInteractionMs || now - u.lastInteractionMs <= 45000)
  ).length;
  const bannedCount = users.filter((u) => u.banned).length;

  const runAdminOp = async (uid: string, label: string, fn: () => Promise<void>) => {
    setBusyUid(uid);
    setActionMsg(null);
    try {
      await fn();
      soundEngine.play('uiSelect');
      setActionMsg(label);
    } catch (err) {
      soundEngine.play('lockedError');
      setActionMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyUid(null);
    }
  };

  const parsedCoinDelta = Math.max(1, Math.min(1000000, Math.round(Number(coinDeltaInput) || 1000)));

  return (
    <div
      data-testid="admin-monitor-modal"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in"
    >
      <div className="w-full max-w-7xl h-[92dvh] rounded-3xl bg-white border border-slate-300 shadow-2xl flex flex-col overflow-hidden animate-modal-pop">
        {/* Header Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shadow-md font-bold">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-base sm:text-xl text-white tracking-wide">
                  ADMIN COMMAND CENTER
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono-num font-bold">
                  LIVE FIRESTORE
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Logged in as <span className="font-semibold text-amber-300">{currentUserEmail}</span> (45s Inactivity Auto-Offline)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden md:flex items-center gap-1.5 text-xs font-mono-num">
              <span className="px-3 py-1 rounded-xl bg-white/10 border border-white/15 font-bold text-slate-200">
                Total: {users.length}
              </span>
              <span className="px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-500/30 font-bold text-emerald-300">
                Online: {onlineCount}
              </span>
              <span className="px-3 py-1 rounded-xl bg-sky-500/20 border border-sky-500/30 font-bold text-sky-300">
                In Match: {inMatchCount}
              </span>
              <span className="px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-500/30 font-bold text-rose-300">
                Flagged: {bannedCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('uiClick');
                onClose();
              }}
              aria-label="Close Admin Monitor"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toolbar: Search & Filter */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50 shrink-0">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search players by name, email, or UID..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 shadow-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 'online', 'in-match', 'offline', 'banned'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  soundEngine.play('uiClick');
                  setFilter(st);
                }}
                className={`px-3 py-1 rounded-xl text-xs font-display font-bold uppercase tracking-wide border transition cursor-pointer ${
                  filter === st
                    ? 'bg-slate-900 border-slate-950 text-white shadow-xs'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {loadErr && (
          <div className="mx-4 mt-2 rounded-xl bg-rose-50 border border-rose-300 px-3.5 py-2 text-xs font-semibold text-rose-800">
            {loadErr}
          </div>
        )}

        {/* Mobile View Switcher */}
        <div className="lg:hidden px-3 py-2 border-b border-slate-200 bg-slate-100 grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.play('uiClick');
              setMobileView('list');
            }}
            className={`py-1.5 rounded-xl font-display font-bold text-xs uppercase border cursor-pointer ${
              mobileView === 'list'
                ? 'bg-slate-900 border-slate-950 text-white'
                : 'bg-white border-slate-300 text-slate-700'
            }`}
          >
            Players ({filteredUsers.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('uiClick');
              setMobileView('inspector');
            }}
            className={`py-1.5 rounded-xl font-display font-bold text-xs uppercase border truncate px-2 cursor-pointer ${
              mobileView === 'inspector'
                ? 'bg-amber-400 border-amber-500 text-slate-950'
                : 'bg-white border-slate-300 text-slate-700'
            }`}
          >
            Inspector{selectedUser ? ` · ${selectedUser.displayName}` : ''}
          </button>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Player Registry List */}
          <div
            className={`${
              mobileView === 'list' ? 'block' : 'hidden lg:block'
            } lg:col-span-7 border-b lg:border-b-0 lg:border-r border-slate-200 overflow-y-auto p-3 sm:p-4 space-y-2 bg-[#f8fafc]`}
          >
            {filteredUsers.length === 0 ? (
              <div className="h-48 flex flex-col items-center justify-center text-slate-400 text-xs">
                <Users className="w-8 h-8 mb-2 opacity-50" />
                <span className="font-semibold">No player accounts match this filter.</span>
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isSelected = selectedUser?.uid === u.uid;
                const isReallyOnline =
                  !u.banned &&
                  u.onlineStatus !== 'offline' &&
                  (!u.lastInteractionMs || now - u.lastInteractionMs <= 45000);
                const displayStatus = u.banned
                  ? 'banned'
                  : isReallyOnline
                  ? u.onlineStatus
                  : 'offline';
                const fav = FIGHTER_BY_ID[u.favoriteFighter];

                return (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => {
                      soundEngine.play('uiClick');
                      setSelectedUid(u.uid);
                      setMobileView('inspector');
                    }}
                    className={`w-full text-left rounded-2xl p-3 border transition cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-400/30 shadow-md'
                        : 'bg-white border-slate-200 hover:border-slate-300 shadow-xs'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {u.photoURL ? (
                        <img
                          src={u.photoURL}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-xl object-cover border border-slate-300 shrink-0 shadow-xs"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-slate-200 text-slate-700 font-display font-bold text-sm flex items-center justify-center shrink-0">
                          {u.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-sm text-slate-950 truncate">
                            {u.displayName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-display font-bold uppercase tracking-wider ${
                              displayStatus === 'in-match'
                                ? 'bg-sky-100 text-sky-800 border border-sky-300'
                                : displayStatus === 'online'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : displayStatus === 'banned'
                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                : 'bg-slate-100 text-slate-600 border border-slate-300'
                            }`}
                          >
                            {displayStatus}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 truncate">{u.email}</div>
                        <div className="text-[10px] text-slate-500 font-mono-num">
                          Last seen {formatTs(u.lastInteractionMs ?? u.lastLoginMs)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 font-mono-num text-xs font-bold">
                        <Coins className="w-3 h-3 text-amber-600" />
                        <span>{u.coins.toLocaleString()}</span>
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-700 font-semibold">
                        {u.wins}W - {u.losses}L · {u.totalKOs} KO
                      </div>
                      <div className="text-[10px] font-display font-bold text-slate-600">
                        Fav: {fav?.name ?? u.favoriteFighter}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Selected Player Inspector & Advanced Controls */}
          <div
            className={`${
              mobileView === 'inspector' ? 'block' : 'hidden lg:block'
            } lg:col-span-5 overflow-y-auto p-4 bg-white space-y-4`}
          >
            {selectedUser ? (
              <div className="space-y-4">
                {/* Profile Overview Card */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {selectedUser.photoURL ? (
                        <img
                          src={selectedUser.photoURL}
                          alt={selectedUser.displayName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-2xl object-cover border border-slate-300 shrink-0 shadow-xs"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                          {selectedUser.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-display font-bold text-base text-slate-950 truncate">
                          {selectedUser.displayName}
                        </div>
                        <div className="text-xs text-slate-600 truncate">{selectedUser.email}</div>
                      </div>
                    </div>

                    <div className="px-3 py-1.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 font-mono-num font-bold text-sm shrink-0">
                      {selectedUser.coins.toLocaleString()} Coins
                    </div>
                  </div>

                  {/* Stats Grid Editor */}
                  <div className="grid grid-cols-4 gap-2 text-center text-xs font-mono-num">
                    <div className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs">
                      <div className="font-bold text-slate-900">{selectedUser.matchesPlayed}</div>
                      <div className="text-[9px] text-slate-500 font-display">MATCHES</div>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs">
                      <div className="font-bold text-emerald-700">{selectedUser.wins}</div>
                      <div className="text-[9px] text-slate-500 font-display">WINS</div>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs">
                      <div className="font-bold text-rose-600">{selectedUser.losses}</div>
                      <div className="text-[9px] text-slate-500 font-display">LOSSES</div>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs">
                      <div className="font-bold text-amber-700">{selectedUser.totalKOs}</div>
                      <div className="text-[9px] text-slate-500 font-display">KOS</div>
                    </div>
                  </div>

                  {/* Direct Stats / Inventory Revoke Panel */}
                  <div className="pt-2 border-t border-slate-200 space-y-3">
                    <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-700">
                      Coin &amp; Currency Grant / Deduct
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        value={coinDeltaInput}
                        onChange={(e) => setCoinDeltaInput(e.target.value)}
                        className="w-28 h-9 px-3 rounded-xl bg-white border border-slate-300 font-mono-num text-xs font-bold text-slate-900 shadow-xs"
                      />
                      <button
                        type="button"
                        disabled={busyUid === selectedUser.uid}
                        onClick={() =>
                          void runAdminOp(
                            selectedUser.uid,
                            `Granted +${parsedCoinDelta} Coins to ${selectedUser.displayName}`,
                            () => adminUpdateUserCoins(selectedUser.uid, selectedUser.coins + parsedCoinDelta)
                          )
                        }
                        className="flex-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-display font-bold text-xs flex items-center justify-center gap-1 cursor-pointer shadow-sm transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Grant Coins</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyUid === selectedUser.uid}
                        onClick={() =>
                          void runAdminOp(
                            selectedUser.uid,
                            `Deducted -${parsedCoinDelta} Coins from ${selectedUser.displayName}`,
                            () => adminUpdateUserCoins(selectedUser.uid, Math.max(0, selectedUser.coins - parsedCoinDelta))
                          )
                        }
                        className="flex-1 h-9 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1 cursor-pointer shadow-sm transition"
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>Deduct</span>
                      </button>
                    </div>

                    {/* Skin & Emote Revoke Section */}
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-700 flex items-center justify-between">
                        <span>Unlocked Skins ({selectedUser.unlockedSkins.length})</span>
                        <span className="text-[10px] text-slate-500 font-normal">Click skin to revoke</span>
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-2 rounded-xl bg-white border border-slate-200">
                        {selectedUser.unlockedSkins.length === 0 ? (
                          <span className="text-[11px] text-slate-400 py-1">No unlocked skins.</span>
                        ) : (
                          selectedUser.unlockedSkins.map((skinKey) => (
                            <button
                              key={skinKey}
                              type="button"
                              title="Click to Revoke Skin"
                              onClick={() => {
                                soundEngine.play('uiClick');
                                const nextSkins = selectedUser.unlockedSkins.filter((s) => s !== skinKey);
                                void runAdminOp(
                                  selectedUser.uid,
                                  `Revoked skin ${skinKey} from ${selectedUser.displayName}`,
                                  () => adminUpdateUserStatsAndInventory(selectedUser.uid, { unlockedSkins: nextSkins })
                                );
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-mono-num font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <span>{skinKey}</span>
                              <X className="w-3 h-3" />
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <button
                        type="button"
                        disabled={busyUid === selectedUser.uid}
                        onClick={() =>
                          void runAdminOp(
                            selectedUser.uid,
                            `Reset career stats for ${selectedUser.displayName}`,
                            () => adminResetUserStats(selectedUser.uid)
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                        <span>Reset Stats</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyUid === selectedUser.uid || isAdminEmail(selectedUser.email)}
                        onClick={() =>
                          void runAdminOp(
                            selectedUser.uid,
                            selectedUser.banned ? `Unbanned ${selectedUser.displayName}` : `Banned ${selectedUser.displayName}`,
                            () => adminSetUserBanned(selectedUser.uid, !selectedUser.banned)
                          )
                        }
                        className={`h-9 px-3 rounded-xl border font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs disabled:opacity-45 ${
                          selectedUser.banned
                            ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
                            : 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-800'
                        }`}
                      >
                        {selectedUser.banned ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Unban Account</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5 text-rose-600" />
                            <span>Flag / Ban</span>
                          </>
                        )}
                      </button>
                    </div>

                    {actionMsg && (
                      <div className="rounded-xl bg-sky-50 border border-sky-300 px-3 py-2 text-xs font-semibold text-sky-900">
                        {actionMsg}
                      </div>
                    )}
                  </div>
                </div>

                {/* Match History */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 shadow-xs">
                  <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-900 uppercase">
                    <History className="w-4 h-4 text-sky-600" />
                    <span>Recent Match History ({selectedUser.matchHistory.length})</span>
                  </div>
                  {selectedUser.matchHistory.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      No cloud matches recorded yet.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {selectedUser.matchHistory.map((m, idx) => (
                        <div
                          key={`${m.matchId}-${idx}`}
                          className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-display font-bold ${
                                  m.won ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {m.won ? 'VICTORY' : 'DEFEAT'}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {FIGHTER_BY_ID[m.fighterId]?.name ?? m.fighterId}
                              </span>
                              <span className="text-slate-500 truncate">
                                · {MAP_BY_ID[m.mapId]?.name ?? m.mapId}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono-num">
                              {formatTs(m.timestampMs)} · {m.mode}
                            </div>
                          </div>
                          <div className="text-right font-mono-num shrink-0">
                            <div className="font-bold text-slate-900">
                              {m.kills} KO · {m.damageDealt} DMG
                            </div>
                            <div className="text-[10px] font-bold text-amber-700">
                              +{m.coinsEarned} Coins
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs">
                <ShieldAlert className="w-8 h-8 mb-2 opacity-50" />
                <span className="font-semibold">Select a player account to inspect.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
