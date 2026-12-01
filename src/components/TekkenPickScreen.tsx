import React, { useCallback, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Eye,
  Flame,
  Lock,
  LogOut,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  FIGHTER_BY_ID,
  FIGHTERS,
  FighterId,
  GAME_MODES,
  GAME_MODE_BY_ID,
  GameModeId,
  MapId,
  RoomChatMessage,
  RoomState,
  SKIN_LABELS,
  SKIN_ORDER,
  SkinId,
  getFighterSkinMeta,
} from '../shared/gameData.ts';
import { AWAKENING_CONFIG } from '../shared/awakeningConfig.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';
import { DOMAIN_CONFIGS } from '../game/domainLogic.ts';
import { TekkenStagePreview } from './TekkenStagePreview.tsx';
import { FighterSpiderRadar } from './FighterSpiderRadar.tsx';
import { FighterLockBadge } from './FighterLockBadge.tsx';
import { SkillDemoPreview, SkillDemoTab } from './SkillDemoPreview.tsx';
import { FullscreenControls } from './FullscreenControls.tsx';
import { MusicToggleButton } from './MusicToggleButton.tsx';
import { RoomChatBox } from './RoomChatBox.tsx';
import { soundEngine } from '../game/soundEngine.ts';
import type { GuestSession, UserAccount } from '../game/accountStore.ts';
import type { CloudUserProfile } from '../game/firebaseUsers.ts';
import { getSkinPrice, isSkinUnlocked } from '../game/shopLogic.ts';
import { enterFullscreenForPlay } from '../hooks/usePWAInstall.ts';

interface TekkenPickScreenProps {
  room: RoomState;
  playerId: string;
  account: UserAccount | null;
  cloudUser: CloudUserProfile | null;
  guestSession?: GuestSession | null;
  bonusCoins?: number;
  isAdmin: boolean;
  pingMs: number | null;
  errorMessage: string | null;
  selectedSkin: SkinId;
  unlockedSkins: string[];
  chatMessages: RoomChatMessage[];
  unreadChatCount: number;
  chatOpen: boolean;
  onToggleChat: () => void;
  onSendChat: (text: string) => void;
  onSelectFighter: (fighterId: FighterId) => void;
  onSelectSkin: (skinId: SkinId) => void;
  onSelectMap?: (mapId: MapId) => void;
  onVoteMap?: (mapId: MapId) => void;
  onSelectMode?: (gameMode: GameModeId) => void;
  onSetRounds?: (winsToWin: 1 | 2 | 3) => void;
  onToggleReady: (ready: boolean) => void;
  onStartNow: () => void;
  onOpenShop: (initialFighterId?: FighterId, initialSkinId?: SkinId) => void;
  onOpenFriends?: () => void;
  friendBadgeCount?: number;
  onOpenAdminMonitor: () => void;
  onGoogleSignIn?: () => void;
  onLeave: () => void;
  stagePaused?: boolean;
}

const toHex = (hexNum: number): string => `#${hexNum.toString(16).padStart(6, '0')}`;

export const TekkenPickScreen: React.FC<TekkenPickScreenProps> = ({
  room,
  playerId,
  account,
  cloudUser,
  guestSession = null,
  bonusCoins = 0,
  isAdmin,
  pingMs,
  errorMessage,
  selectedSkin,
  unlockedSkins,
  chatMessages,
  unreadChatCount,
  chatOpen,
  onToggleChat,
  onSendChat,
  onSelectFighter,
  onSelectSkin,
  onSelectMode,
  onSetRounds,
  onToggleReady,
  onStartNow,
  onOpenShop,
  onOpenFriends,
  friendBadgeCount = 0,
  onOpenAdminMonitor,
  onGoogleSignIn,
  onLeave,
  stagePaused = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [skillsDrawerOpen, setSkillsDrawerOpen] = useState(false);
  const [demoTab, setDemoTab] = useState<SkillDemoTab>('m1');
  const [impactPulseSeq, setImpactPulseSeq] = useState(0);

  const me = room.players.find((p) => p.playerId === playerId);
  const myFighterId: FighterId = me?.fighterId ?? 'jm';
  const candidateSkin: SkinId = selectedSkin ?? me?.skinId ?? 'classic';
  const mySkinId: SkinId = isSkinUnlocked(unlockedSkins, myFighterId, candidateSkin)
    ? candidateSkin
    : 'classic';
  const mySpec = FIGHTER_BY_ID[myFighterId];
  const skinPal = resolveSkinVfxPalette(myFighterId, mySkinId);
  const accentHex = toHex(skinPal.primaryHex);
  const glowHex = toHex(skinPal.additiveHex);
  const isHost = room.hostId === playerId;
  const canStart = room.isSoloPractice || room.isTrainingMode || room.players.length >= 2;
  const baseCoins = cloudUser?.coins ?? account?.coins ?? guestSession?.coins ?? null;
  const displayCoins = baseCoins !== null ? baseCoins + bonusCoins : bonusCoins > 0 ? bonusCoins : null;

  const triggerImpact = useCallback(() => {
    setImpactPulseSeq((v) => v + 1);
  }, []);

  const cycleSkin = (dir: -1 | 1) => {
    soundEngine.unlock();
    const unlockedForFighter = SKIN_ORDER.filter((sid) =>
      isSkinUnlocked(unlockedSkins, myFighterId, sid)
    );
    if (unlockedForFighter.length <= 1) {
      soundEngine.play('uiClick');
      onOpenShop(myFighterId, 'ascended');
      return;
    }
    soundEngine.play('uiSelect');
    const idx = Math.max(0, unlockedForFighter.indexOf(mySkinId));
    const nextIdx = (idx + dir + unlockedForFighter.length) % unlockedForFighter.length;
    onSelectSkin(unlockedForFighter[nextIdx]);
    triggerImpact();
  };

  const copyInvite = async () => {
    soundEngine.unlock();
    soundEngine.play('uiClick');
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.roomCode);
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const activeModeLabel = room.isTrainingMode
    ? 'TRAINING'
    : GAME_MODE_BY_ID[room.gameMode]?.shortLabel ?? 'CLASSIC FFA';

  const skillChips = [
    { tab: 'm1' as const, key: 'M1', name: mySpec.m1Combo.stepNames[0] },
    { tab: 'skill1' as const, key: '1', name: mySpec.abilities[2].name },
    { tab: 'skill2' as const, key: '2', name: mySpec.abilities[3].name },
    { tab: 'ultimate' as const, key: '3', name: mySpec.abilities[4].name },
    { tab: 'awakening' as const, key: 'ORB', name: AWAKENING_CONFIG.AWAKENED_KITS[myFighterId].awakenedTitle },
    { tab: 'domain' as const, key: 'V', name: DOMAIN_CONFIGS[myFighterId].domainName },
  ];

  return (
    <div className="fixed inset-0 w-full h-full bg-[#cdd8e6] text-slate-900 flex flex-col justify-between px-1.5 py-1 sm:px-4 sm:py-2.5 overflow-hidden safe-area-pad animate-screen-enter select-none">
      {/* Dynamic Fighter/Skin Studio Spotlight Backdrop */}
      <div
        className="pointer-events-none fixed inset-0 transition-all duration-500"
        style={{
          background: `radial-gradient(ellipse 68% 60% at 44% 48%, ${glowHex}40, rgba(219, 228, 240, 0.72) 55%, rgba(169, 184, 206, 0.96) 100%)`,
        }}
      />

      {/* Full-Bleed Interactive 3D Hero Stage */}
      <div
        data-testid="stage-preview"
        className="fixed inset-0 z-0 pointer-events-auto"
      >
        <TekkenStagePreview
          fighterId={myFighterId}
          skinId={mySkinId}
          pulseSeq={impactPulseSeq}
          variant="semi-light"
          interactive
          useSelectionPose
          onTapFighter={() => {
            soundEngine.unlock();
            soundEngine.play('uiSelect');
            triggerImpact();
          }}
          paused={stagePaused || skillsDrawerOpen}
        />
      </div>

      {/* Crisp Non-Blocking Impact-Frame Flash Overlay on Fighter/Skin/Lock-In */}
      {impactPulseSeq > 0 && (
        <div
          key={impactPulseSeq}
          data-testid="impact-frame-overlay"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5] animate-impact-frame"
          style={{
            background: `radial-gradient(circle at 46% 48%, rgba(255,255,255,0.58) 0%, ${glowHex}36 34%, transparent 72%)`,
          }}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="w-full h-full opacity-55"
          >
            <g stroke={accentHex} strokeWidth="0.35">
              <line x1="50" y1="50" x2="8" y2="6" />
              <line x1="50" y1="50" x2="92" y2="8" />
              <line x1="50" y1="50" x2="4" y2="46" />
              <line x1="50" y1="50" x2="96" y2="52" />
              <line x1="50" y1="50" x2="10" y2="92" />
              <line x1="50" y1="50" x2="90" y2="90" />
              <line x1="50" y1="50" x2="32" y2="4" />
              <line x1="50" y1="50" x2="68" y2="96" />
            </g>
          </svg>
        </div>
      )}

      {/* TIER 1: Sleek Floating Top Room Bar + P1–P5 Squad Strip (with Locked Character Portrait Busts on Top of Player IDs) */}
      <div className="relative z-20 w-full max-w-7xl mx-auto flex flex-col gap-1 shrink-0 pointer-events-none">
        <div className="pointer-events-auto flex items-center justify-between gap-1 sm:gap-1.5 bg-white/88 backdrop-blur-md border border-slate-300/90 rounded-xl px-2 py-1 sm:px-2.5 sm:py-1.5 shadow-sm">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[9px] font-display font-bold uppercase tracking-wider text-slate-500 hidden sm:inline">
                {room.isTrainingMode ? 'Training' : room.isSoloPractice ? 'Bot' : 'Room'}
              </span>
              <span className="font-mono-num text-sm sm:text-base font-bold tracking-widest text-amber-700 leading-none">
                {room.roomCode}
              </span>
            </div>

            {!room.isSoloPractice && !room.isTrainingMode && (
              <button
                type="button"
                onClick={copyInvite}
                className="ui-interactive min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-white border border-slate-300 text-[10px] sm:text-[11px] font-semibold text-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-sky-600" />}
                <span className="hidden xs:inline sm:inline">{copied ? 'Copied' : 'Invite'}</span>
              </button>
            )}

            {!room.isSoloPractice && !room.isTrainingMode && onOpenFriends && (
              <button
                type="button"
                data-testid="pick-friends-btn"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiSelect');
                  onOpenFriends();
                }}
                className="relative ui-interactive min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-[10px] sm:text-[11px] font-display font-bold text-sky-800 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                title="Invite Friends"
              >
                <Users className="w-3 h-3 shrink-0" />
                <span className="hidden md:inline">Friends</span>
                {friendBadgeCount > 0 && (
                  <span className="px-1 rounded-full bg-rose-500 text-white font-mono-num text-[8px] font-black">
                    {friendBadgeCount}
                  </span>
                )}
              </button>
            )}

            {isHost && !room.isTrainingMode && onSelectMode ? (
              <div className="min-h-[28px] sm:min-h-[30px] px-1.5 rounded-lg bg-amber-50 border border-amber-400 text-slate-900 text-[9.5px] sm:text-[10px] font-display font-bold uppercase flex items-center gap-1 shrink-0">
                <Swords className="w-3 h-3 text-amber-600 shrink-0" />
                <select
                  aria-label="Game Mode"
                  data-testid="pick-mode-select"
                  value={room.gameMode}
                  onChange={(e) => {
                    soundEngine.unlock();
                    soundEngine.play('uiSelect');
                    onSelectMode(e.target.value as GameModeId);
                  }}
                  className="bg-transparent font-display font-bold uppercase text-slate-900 focus:outline-none cursor-pointer"
                >
                  {GAME_MODES.map((gm) => (
                    <option key={gm.id} value={gm.id}>
                      {gm.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-700 text-[9.5px] sm:text-[10px] font-display font-bold uppercase flex items-center gap-1 whitespace-nowrap truncate">
                <Swords className="w-3 h-3 text-amber-600 shrink-0" />
                <span className="truncate">{activeModeLabel}</span>
              </span>
            )}

            {room.gameMode === 'classic' && !room.isTrainingMode && (
              isHost && onSetRounds ? (
                <div
                  data-testid="pick-rounds-selector"
                  className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-300 shrink-0"
                  title="Rounds to Win"
                >
                  {([1, 2, 3] as const).map((rCount) => {
                    const active = room.winsToWin === rCount;
                    return (
                      <button
                        key={rCount}
                        type="button"
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.play('uiSelect');
                          onSetRounds(rCount);
                        }}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-amber-300'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        FT{rCount}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded-lg bg-slate-100 border border-slate-300 font-mono-num text-[9.5px] font-bold text-slate-700 shrink-0">
                  FT{room.winsToWin}
                </span>
              )
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {displayCoins !== null && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiSelect');
                  onOpenShop(myFighterId, mySkinId);
                }}
                className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 font-mono-num text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                <Coins className="w-3 h-3 text-amber-600" />
                <span>{displayCoins.toLocaleString()}</span>
              </button>
            )}

            {!cloudUser && guestSession && onGoogleSignIn && (
              <button
                type="button"
                data-testid="pick-link-google-btn"
                title="Link Google Account (+1,000 Coins)"
                aria-label="Link Google Account (+1,000 Coins)"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiSelect');
                  onGoogleSignIn();
                }}
                className="ui-interactive min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span className="md:hidden">Link +1,000</span>
                <span className="hidden md:inline">Link Google Account (+1,000 Coins)</span>
              </button>
            )}

            <button
              type="button"
              data-testid="open-shop-btn"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('uiSelect');
                onOpenShop(myFighterId, mySkinId);
              }}
              className="ui-interactive min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-500/80 text-slate-950 text-[10px] sm:text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">Shop</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                data-testid="admin-monitor-btn"
                onClick={onOpenAdminMonitor}
                className="ui-interactive min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-white hover:bg-amber-50 border border-amber-400 text-amber-800 text-[10px] sm:text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span className="hidden md:inline">Admin</span>
              </button>
            )}

            {pingMs !== null && (
              <span className="hidden lg:inline text-[10px] font-mono-num text-emerald-700 font-semibold px-1">
                {pingMs}ms
              </span>
            )}

            <RoomChatBox
              messages={chatMessages}
              playerId={playerId}
              unreadCount={unreadChatCount}
              isOpen={chatOpen}
              onToggleOpen={onToggleChat}
              onSendMessage={onSendChat}
            />

            <MusicToggleButton compact variant="semi-light" />

            <FullscreenControls compact lockLandscape variant="light" />

            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('transitionWhoosh');
                onLeave();
              }}
              aria-label="Leave Room"
              className="ui-interactive min-h-[28px] sm:min-h-[30px] px-2 py-0.5 rounded-lg bg-white/85 hover:bg-rose-50 border border-slate-300 text-[10px] sm:text-[11px] font-semibold text-slate-800 hover:text-rose-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">Leave</span>
            </button>
          </div>
        </div>

        {/* Single-Row P1–P5 Squad Slots Strip with Character Portrait Popping On Top of Player ID when Locked In */}
        <div
          data-testid="player-slots-strip"
          className="pointer-events-auto grid grid-cols-5 gap-1 sm:gap-1.5 pt-4 sm:pt-4 [@media(max-height:430px)]:pt-3"
        >
          {[0, 1, 2, 3, 4].map((slotIdx) => {
            const p = room.players.find((pl) => pl.slotIndex === slotIdx);
            const fSpec = p ? FIGHTER_BY_ID[p.fighterId] : null;
            const isSelf = p?.playerId === playerId;
            const isLocked = Boolean(p && p.ready);
            return (
              <div
                key={slotIdx}
                data-testid={`player-slot-${slotIdx + 1}`}
                data-locked={isLocked ? 'true' : 'false'}
                className={`relative rounded-lg px-1.5 sm:px-2.5 py-1 sm:py-1.5 [@media(max-height:430px)]:py-0.5 border transition flex items-center justify-between gap-1 min-w-0 backdrop-blur-md ${
                  p
                    ? isLocked
                      ? 'bg-white/95 shadow-sm'
                      : isSelf
                      ? 'bg-white/88 border-amber-500 shadow-xs'
                      : 'bg-white/78 border-slate-300/90'
                    : 'bg-slate-200/55 border-slate-300/60 opacity-70'
                }`}
                style={
                  isLocked && fSpec
                    ? {
                        borderColor: fSpec.color,
                        boxShadow: `0 4px 14px ${fSpec.color}40`,
                      }
                    : undefined
                }
              >
                {/* Locked-in Character Bust popping right ON TOP of Player ID */}
                {isLocked && p && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 sm:left-2.5 sm:translate-x-0 sm:-top-5 z-20 pointer-events-none">
                    <FighterLockBadge
                      fighterId={p.fighterId}
                      skinId={p.skinId ?? 'classic'}
                      size="sm"
                    />
                  </div>
                )}

                <div className={`flex items-center justify-center sm:justify-start gap-1 min-w-0 flex-1 ${isLocked ? 'sm:pl-7 pt-1 sm:pt-0' : ''}`}>
                  <span
                    className="w-1.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: fSpec?.color ?? '#64748b' }}
                  />
                  <span className="text-[9px] sm:text-[10px] font-mono-num font-bold text-slate-600 shrink-0">
                    P{slotIdx + 1}
                  </span>
                  <span className={`text-[9.5px] sm:text-[11px] font-semibold text-slate-900 truncate ${isLocked ? 'hidden sm:inline' : ''}`}>
                    {p ? p.name : 'Open'}
                  </span>
                </div>
                {p && (
                  <span
                    className={`hidden sm:inline text-[9px] font-display font-bold shrink-0 ${
                      isLocked ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {isLocked ? 'LOCKED' : '·'}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {errorMessage && (
          <div className="pointer-events-auto rounded-lg bg-rose-50 border border-rose-300 px-2.5 py-1 text-[10px] text-rose-700 font-medium truncate">
            {errorMessage}
          </div>
        )}
      </div>

      {/* TIER 2: Floating Fighter Nameplate + Skin Controls (Left) & Spider-Web Stats + Skills (Right / Compact Lower Portrait) */}
      <div className="relative z-10 w-full max-w-7xl mx-auto my-0.5 sm:my-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5 sm:gap-3 flex-1 min-h-0 pointer-events-none">
        {/* Left Floating Column: Fighter Title + Skin Switcher (leaves center 3D character completely clear) */}
        <div className="pointer-events-auto flex flex-col justify-between sm:justify-center gap-1.5 sm:gap-2.5 sm:max-w-[270px] md:max-w-[300px]">
          <div className="rounded-xl sm:rounded-2xl bg-white/84 backdrop-blur-md border border-slate-300/90 px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[8.5px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-700 truncate">
                  {mySpec.title} · {mySpec.m1Combo.rangeIdentity}
                </div>
                <h2 className="font-display font-bold text-lg sm:text-2xl md:text-3xl text-slate-950 tracking-tight leading-none mt-0.5 truncate">
                  {mySpec.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiSelect');
                  triggerImpact();
                }}
                title="Trigger Pose & Impact Frame"
                className="ui-interactive w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-400/25 hover:bg-amber-400/45 border border-amber-500/40 text-amber-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>

            <div className="mt-1.5 flex items-center gap-1.5 text-[9px] sm:text-[10px] font-mono-num font-bold text-slate-700">
              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300">
                HP {mySpec.maxHp}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-800">
                STM {mySpec.maxStamina}
              </span>
              <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 truncate">
                {getFighterSkinMeta(myFighterId, mySkinId).name}
              </span>
            </div>
          </div>

          {/* Floating Skin Switcher */}
          <div
            data-testid="skin-switcher"
            className="rounded-xl bg-white/86 backdrop-blur-md border border-slate-300/90 px-1.5 py-1 sm:px-2 sm:py-1.5 flex items-center justify-between gap-1 shadow-sm"
          >
            <button
              type="button"
              aria-label="Previous Skin"
              onClick={() => cycleSkin(-1)}
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-slate-200/80 hover:bg-slate-300 text-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>

            <div className="grid grid-cols-3 gap-1 flex-1 min-w-0">
              {SKIN_ORDER.map((sid) => {
                const unlocked = isSkinUnlocked(unlockedSkins, myFighterId, sid);
                const active = mySkinId === sid && unlocked;
                const price = getSkinPrice(sid);
                const meta = getFighterSkinMeta(myFighterId, sid);
                return (
                  <button
                    key={sid}
                    type="button"
                    data-skin-id={sid}
                    data-skin-locked={unlocked ? 'false' : 'true'}
                    onClick={() => {
                      soundEngine.unlock();
                      if (!unlocked) {
                        soundEngine.play('lockedError');
                        onOpenShop(myFighterId, sid);
                        return;
                      }
                      soundEngine.play('uiSelect');
                      onSelectSkin(sid);
                      triggerImpact();
                    }}
                    className={`min-h-[24px] sm:min-h-[28px] px-1 sm:px-1.5 py-0.5 rounded-md sm:rounded-lg text-[8.5px] sm:text-[10px] font-display font-bold uppercase border transition cursor-pointer flex items-center justify-center gap-1 truncate ${
                      active
                        ? 'text-slate-950 shadow-xs'
                        : unlocked
                        ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-white'
                        : 'bg-slate-100/70 border-slate-300/70 text-slate-500 hover:border-amber-500 hover:text-amber-800'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: meta.accentColor,
                            borderColor: '#0f172a',
                          }
                        : undefined
                    }
                    title={meta.name}
                  >
                    {!unlocked && <Lock className="w-2.5 h-2.5 shrink-0 text-amber-600" />}
                    <span className="truncate">{SKIN_LABELS[sid]}</span>
                    {!unlocked && (
                      <span className="hidden lg:inline font-mono-num text-[8px] text-amber-700 shrink-0">
                        {price}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Next Skin"
              onClick={() => cycleSkin(1)}
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-slate-200/80 hover:bg-slate-300 text-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>

        {/* Spacer leaving center open on sm+ so 3D hero stands unobstructed */}
        <div className="flex-1 min-h-[120px] sm:min-h-0" />

        {/* Right Floating Intel Card: Spider-Web Radar + Fighter Skills ONLY */}
        <div className="pointer-events-auto sm:w-[270px] md:w-[310px] lg:w-[345px] [@media(max-height:430px)]:w-[325px] rounded-xl sm:rounded-2xl bg-white/86 backdrop-blur-md border border-slate-300/90 p-2 sm:p-2.5 lg:p-3 [@media(max-height:430px)]:p-1.5 flex flex-col gap-1.5 [@media(max-height:430px)]:gap-1 shadow-sm shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[8.5px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-700 truncate">
                <Flame className="w-3 h-3 shrink-0" />
                <span className="truncate">{mySpec.passive.name}</span>
              </div>
              <p className="hidden md:block [@media(max-height:430px)]:hidden text-[10.5px] text-slate-600 mt-0.5 line-clamp-1">
                {mySpec.passive.shortDesc}
              </p>
            </div>

            <button
              type="button"
              data-testid="skills-preview-btn"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('uiSelect');
                setSkillsDrawerOpen(true);
              }}
              className="ui-interactive btn-shimmer min-h-[26px] sm:min-h-[30px] [@media(max-height:430px)]:min-h-[24px] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-500/80 text-slate-950 text-[9.5px] sm:text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>SKILLS &amp; 3D</span>
            </button>
          </div>

          {/* Portrait (< sm) & short landscape (< 430px height) put Spider-Web Radar beside Skill chips; desktop stacks */}
          <div className="flex sm:flex-col [@media(max-height:430px)]:flex-row items-center sm:items-stretch [@media(max-height:430px)]:items-center gap-1.5 sm:gap-2 [@media(max-height:430px)]:gap-1.5">
            <div className="shrink-0 flex justify-center [@media(max-height:430px)]:scale-[0.86] [@media(max-height:430px)]:-mx-2 [@media(max-height:430px)]:-my-2">
              <FighterSpiderRadar
                stats={mySpec.radarStats}
                accentColor={accentHex}
                compact
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 [@media(max-height:430px)]:grid-cols-2 gap-1 flex-1 min-w-0">
              {skillChips.map((chip) => (
                <button
                  key={chip.tab}
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiClick');
                    setDemoTab(chip.tab);
                    setSkillsDrawerOpen(true);
                  }}
                  className="ui-interactive rounded-lg bg-slate-100/90 hover:bg-amber-50 border border-slate-300/80 hover:border-amber-500 px-1.5 py-1 [@media(max-height:430px)]:py-0.5 text-left cursor-pointer transition min-w-0"
                  title={`${chip.key}: ${chip.name}`}
                >
                  <div className="text-[7.5px] sm:text-[8px] font-mono-num font-bold text-amber-700 leading-none">
                    {chip.key}
                  </div>
                  <div className="text-[8.5px] sm:text-[10px] font-display font-bold text-slate-900 truncate mt-0.5">
                    {chip.name}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Toggleable SKILLS & PREVIEW Modal */}
      {skillsDrawerOpen && (() => {
        const awKit = AWAKENING_CONFIG.AWAKENED_KITS[myFighterId];
        const domCfg = DOMAIN_CONFIGS[myFighterId];
        const tabs: Array<{ id: SkillDemoTab; label: string; badge: string }> = [
          { id: 'passive', label: 'Passive', badge: 'PASSIVE' },
          { id: 'm1', label: 'M1 Combo', badge: 'M1 / J' },
          { id: 'skill1', label: 'Skill 1', badge: 'KEY 1' },
          { id: 'skill2', label: 'Skill 2', badge: 'KEY 2' },
          { id: 'ultimate', label: 'Ultimate', badge: 'KEY 3' },
          { id: 'awakening', label: 'Awakening', badge: 'ORB / 4' },
          { id: 'domain', label: 'Domain', badge: 'KEY V' },
        ];

        const activeDetail =
          demoTab === 'passive'
            ? {
                title: mySpec.passive.name,
                subtitle: `${mySpec.name} Combat Identity`,
                desc: mySpec.passive.shortDesc,
                bonus: mySpec.passive.frenzyBonus,
                stats: ['Parry: F (0.26s)', 'Dash: Q (I-frames)', 'Grab: G (Breaks Guard)'],
              }
            : demoTab === 'm1'
            ? {
                title: mySpec.m1Combo.stepNames.join(' → '),
                subtitle: `Signature Basic Attack · ${mySpec.m1Combo.rangeIdentity}`,
                desc: mySpec.abilities[0].shortDesc,
                bonus: `Finisher: ${mySpec.m1Combo.heavyFinisherName} · Combo Link: ${mySpec.comboLink.triggerName} (+${mySpec.comboLink.bonusDamage} DMG)`,
                stats: [
                  `CD ${mySpec.abilities[0].cooldown}s`,
                  `DMG ${mySpec.abilities[0].damage}`,
                  `RNG ${mySpec.abilities[0].range}m`,
                ],
              }
            : demoTab === 'skill1'
            ? {
                title: mySpec.abilities[2].name,
                subtitle: `Skill 1 · Key [${mySpec.abilities[2].keyHint}]`,
                desc: mySpec.abilities[2].shortDesc,
                bonus: `Awakened Form: ${awKit.skill1.name} — ${awKit.skill1.shortDesc}`,
                stats: [
                  `CD ${mySpec.abilities[2].cooldown}s`,
                  `${mySpec.abilities[2].manaCost} Chi`,
                  `DMG ${mySpec.abilities[2].damage}`,
                ],
              }
            : demoTab === 'skill2'
            ? {
                title: mySpec.abilities[3].name,
                subtitle: `Skill 2 · Key [${mySpec.abilities[3].keyHint}]`,
                desc: mySpec.abilities[3].shortDesc,
                bonus: `Awakened Form: ${awKit.skill2.name} — ${awKit.skill2.shortDesc}`,
                stats: [
                  `CD ${mySpec.abilities[3].cooldown}s`,
                  `${mySpec.abilities[3].manaCost} Chi`,
                  `DMG ${mySpec.abilities[3].damage}`,
                ],
              }
            : demoTab === 'ultimate'
            ? {
                title: mySpec.abilities[4].name,
                subtitle: `Signature Ultimate · Key [${mySpec.abilities[4].keyHint}]`,
                desc: mySpec.abilities[4].shortDesc,
                bonus: `Awakened Ultimate: ${awKit.skill3.name} — ${awKit.skill3.shortDesc}`,
                stats: [
                  `CD ${mySpec.abilities[4].cooldown}s`,
                  `${mySpec.abilities[4].manaCost} Chi`,
                  `DMG ${mySpec.abilities[4].damage}`,
                ],
              }
            : demoTab === 'awakening'
            ? {
                title: awKit.awakenedTitle,
                subtitle: `Awakened Surge & Secret Finisher [${awKit.skill4.keyHint}]`,
                desc: awKit.skill4.shortDesc,
                bonus: `Clash Finisher: ${awKit.clashLabel} · Collect Awakening Orbs for 2× HP/Chi & 20m/s speed.`,
                stats: [
                  `CD ${awKit.skill4.cooldown}s`,
                  `${awKit.skill4.chiCost} Chi`,
                  `DMG ${awKit.skill4.damage}`,
                ],
              }
            : {
                title: domCfg.domainName,
                subtitle: `Domain Expansion · Key [V] at 100% Gauge`,
                desc:
                  myFighterId === 'jm'
                    ? 'Locks all inside with a top-down Overhead Center Camera while JM auto-dashes edge-to-edge in flash-step speedster form, leaving permanent glowing laser lines across the floor that explode on enemy contact.'
                    : myFighterId === 'prime'
                    ? 'Transforms the arena into a blazing magma crucible: rapid 0.45s volcanic geysers, continuous falling Giant Meteor Fists, and +30% M1 speed / -40% Dash CD overdrive gauntlets.'
                    : domCfg.subtitle,
                bonus: `Barrier Radius ${domCfg.radius}m · Duration ${domCfg.durationSec}s · Zero-escape barrier lock once sealed.`,
                stats: [`Radius ${domCfg.radius}m`, `${domCfg.durationSec}s`, 'Barrier Locked'],
              };

        return (
          <div
            data-testid="skills-preview-drawer"
            className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-2 sm:p-5 animate-fade-in"
            onClick={() => setSkillsDrawerOpen(false)}
          >
            <div
              className="w-full max-w-4xl max-h-[92dvh] rounded-2xl bg-[#e6edf5] border border-slate-300 shadow-2xl overflow-hidden flex flex-col animate-modal-pop text-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-2.5 bg-white/85 border-b border-slate-300/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: mySpec.color }} />
                  <span className="font-display font-bold text-sm sm:text-base truncate text-slate-950">
                    {mySpec.name} · SKILLS &amp; 3D PREVIEW
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="close-skills-preview-btn"
                  onClick={() => setSkillsDrawerOpen(false)}
                  className="w-8 h-8 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-3 py-2 bg-slate-200/70 border-b border-slate-300/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {tabs.map((t) => {
                  const active = demoTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-demo-tab={t.id}
                      onClick={() => {
                        soundEngine.unlock();
                        soundEngine.play('uiClick');
                        setDemoTab(t.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-display font-bold uppercase whitespace-nowrap cursor-pointer transition flex items-center gap-1.5 ${
                        active
                          ? 'bg-amber-400 border-amber-500 text-slate-950'
                          : 'bg-white/75 border-slate-300 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className="text-[9px] font-mono-num px-1 rounded bg-slate-900 text-amber-300">
                        {t.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 flex-1 min-h-0 overflow-y-auto">
                <div className="sm:col-span-7 h-[190px] sm:h-[260px] relative rounded-xl overflow-hidden border border-slate-300 bg-slate-900">
                  <SkillDemoPreview fighterId={myFighterId} skinId={mySkinId} demoTab={demoTab} />
                  <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-mono-num text-amber-300 pointer-events-none">
                    LIVE 3D SIMULATION · DRAG TO ORBIT
                  </div>
                </div>
                <div className="sm:col-span-5 flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      {activeDetail.subtitle}
                    </div>
                    <h4 className="font-display font-bold text-lg sm:text-xl text-slate-950 mt-0.5">
                      {activeDetail.title}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-700 mt-1.5 leading-relaxed">
                      {activeDetail.desc}
                    </p>
                    <div className="mt-2.5 rounded-xl bg-amber-100/80 border border-amber-300 p-2 text-[11px] text-amber-950 font-medium leading-snug">
                      {activeDetail.bonus}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-300/80">
                    {activeDetail.stats.map((st) => (
                      <span
                        key={st}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 font-mono-num text-[10px] font-bold"
                      >
                        {st}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TIER 3: Sleek Floating Bottom Roster Dock + Lock In / Start Fight */}
      <div className="relative z-20 w-full max-w-7xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1 sm:gap-2 bg-white/88 backdrop-blur-md border border-slate-300/90 rounded-xl sm:rounded-2xl p-1 sm:p-2 shadow-md shrink-0">
        <div className="grid grid-cols-5 gap-1 sm:gap-1.5 flex-1 min-w-0">
          {FIGHTERS.map((f) => {
            const isSelected = myFighterId === f.id;
            const pickedBy = room.players.filter((p) => p.fighterId === f.id);
            return (
              <button
                key={f.id}
                type="button"
                data-fighter-id={f.id}
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiSelect');
                  onSelectFighter(f.id);
                  triggerImpact();
                }}
                className={`ui-interactive min-h-[32px] sm:min-h-[44px] rounded-lg sm:rounded-xl px-1 sm:px-2 py-0.5 sm:py-1 border text-left transition cursor-pointer min-w-0 flex flex-col justify-between ${
                  isSelected
                    ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-500 shadow-xs'
                    : 'bg-slate-100/80 border-slate-300/80 hover:bg-white'
                }`}
              >
                <div className="w-full h-1 rounded-full" style={{ backgroundColor: f.color }} />
                <div className="flex items-center justify-between gap-0.5 sm:gap-1 mt-0.5 min-w-0">
                  <span className="font-display font-bold text-[9px] sm:text-xs text-slate-950 truncate">
                    {f.name}
                  </span>
                  {pickedBy.length > 0 && (
                    <span
                      className="text-[7.5px] sm:text-[8px] font-mono-num font-bold text-slate-950 px-1 rounded shrink-0"
                      style={{ backgroundColor: f.color }}
                    >
                      P{pickedBy[0].slotIndex + 1}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="lock-in-btn"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.play('uiSelect');
              if (!me?.ready) {
                void enterFullscreenForPlay(true);
              }
              triggerImpact();
              onToggleReady(!me?.ready);
            }}
            className={`btn-shimmer flex-1 sm:flex-none min-h-[34px] sm:min-h-[44px] px-3 sm:px-5 rounded-lg sm:rounded-xl font-display font-bold text-[11px] sm:text-sm tracking-wide transition active:scale-95 cursor-pointer whitespace-nowrap ${
              me?.ready
                ? 'bg-emerald-500 hover:bg-emerald-400 text-white shadow-sm'
                : 'bg-amber-400 hover:bg-amber-300 border border-amber-500/80 text-slate-950 shadow-sm'
            }`}
          >
            {me?.ready ? 'LOCKED ✓' : 'LOCK IN'}
          </button>

          {isHost && (
            <button
              type="button"
              data-testid="start-fight-btn"
              disabled={!canStart}
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('transitionWhoosh');
                void enterFullscreenForPlay(true);
                onStartNow();
              }}
              className="btn-shimmer flex-1 sm:flex-none min-h-[34px] sm:min-h-[44px] px-3 sm:px-5 rounded-lg sm:rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-display font-bold text-[11px] sm:text-sm tracking-wide transition active:scale-95 shadow-sm cursor-pointer whitespace-nowrap"
            >
              {room.isTrainingMode ? 'START TRAINING' : 'START FIGHT'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
