import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Ban,
  Bot,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Film,
  Flame,
  Gamepad2,
  Hash,
  Home,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Skull,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Swords,
  Trophy,
  UserRound,
  Users,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/soundEngine.ts';
import type { GuestSession, UserAccount } from '../game/accountStore.ts';
import type { CloudUserProfile } from '../game/firebaseUsers.ts';
import { isSkinUnlocked } from '../game/shopLogic.ts';
import { canEnterArena } from '../game/userLogic.ts';
import { enterFullscreenOncePerSession } from '../hooks/usePWAInstall.ts';
import { EMOTE_BY_ID, type EmoteId } from '../shared/emotes.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';
import { FullscreenControls } from './FullscreenControls.tsx';
import { MusicToggleButton } from './MusicToggleButton.tsx';
import { TekkenStagePreview } from './TekkenStagePreview.tsx';
import {
  FIGHTER_BY_ID,
  FIGHTERS,
  FighterId,
  GAME_MODES,
  GAME_MODE_BY_ID,
  type GameModeId,
  SKIN_LABELS,
  SKIN_ORDER,
  type SkinId,
  getFighterSkinMeta,
} from '../shared/gameData.ts';

const toCssHex = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

const FIGHTER_CALLOUTS: Record<FighterId, string[]> = {
  prime: ['SHADOW STEP!', 'SILENT CUT!', 'TOO SLOW!'],
  jm: ['SKY SOVEREIGN!', 'WIND SURGE!', 'APEX FLIGHT!'],
  khen: ['SOLAR FLARE!', 'BLAZE STRIKE!', 'UNSTOPPABLE!'],
  marjohn: ['AZURE TEMPEST!', 'TRIPLE FLASH!', 'FULL CHARGE!'],
  damen: ['SONIC OVERDRIVE!', 'WARP SPEED!', 'BLITZ!'],
};

const MODE_ICON_MAP: Record<GameModeId, React.ComponentType<{ className?: string }>> = {
  classic: Swords,
  raid_boss: Skull,
  koth: Crown,
  squad_clash: Users,
  sudden_death: Flame,
  gun_supply_havoc: Package,
  tsb_battlegrounds: Zap,
};

interface LobbyLandingProps {
  initialRoomCode: string;
  initialName: string;
  account: UserAccount | null;
  cloudUser: CloudUserProfile | null;
  guestSession?: GuestSession | null;
  bonusCoins?: number;
  authLoading: boolean;
  authError: string | null;
  isAdmin: boolean;
  isPlaceholderConfig: boolean;
  connectionStatus: 'connecting' | 'connected' | 'disconnected';
  pingMs: number | null;
  errorMessage: string | null;
  appVersion?: number;
  previewFighterId?: FighterId;
  previewSkinId?: SkinId;
  unlockedSkins?: string[];
  equippedEmotes?: EmoteId[];
  onChangePreviewFighter?: (fighterId: FighterId) => void;
  onSelectPreviewSkin?: (fighterId: FighterId, skinId: SkinId) => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onExitGuestToLogin?: () => void;
  onOpenAdminMonitor: () => void;
  onOpenFirebaseGuide: () => void;
  onLoginAccount: (username: string) => void;
  onLogoutAccount: () => void;
  selectedMode: GameModeId;
  onSelectMode: (mode: GameModeId) => void;
  onCreateRoom: (
    name: string,
    opts?: { isSoloPractice?: boolean; isTrainingMode?: boolean; gameMode?: GameModeId }
  ) => void;
  onJoinRoom: (roomCode: string, name: string) => void;
  onOpenCinemaCut: () => void;
  onOpenShop: (fighterId?: FighterId, skinId?: SkinId) => void;
  onOpenEmotes?: () => void;
  onOpenHudCustomizer?: () => void;
  onOpenFriends?: () => void;
  onOpenLeaderboard?: () => void;
  friendBadgeCount?: number;
  stagePaused?: boolean;
  onOpenTutorial?: () => void;
  tutorialCompleted?: boolean;
  tsbOnlineCount?: number;
  onJoinTsb?: (name: string) => void;
}

export const LobbyLanding: React.FC<LobbyLandingProps> = ({
  initialRoomCode,
  initialName,
  account,
  cloudUser,
  guestSession = null,
  bonusCoins = 0,
  authLoading,
  authError,
  isAdmin,
  isPlaceholderConfig,
  connectionStatus,
  pingMs,
  errorMessage,
  appVersion = 30,
  previewFighterId: controlledFighterId,
  previewSkinId = 'classic',
  unlockedSkins = [],
  equippedEmotes = ['take_the_l', 'point_laugh', 'bring_it_on', 'slow_clap'],
  onChangePreviewFighter,
  onSelectPreviewSkin,
  onGoogleSignIn,
  onGoogleSignOut,
  onExitGuestToLogin,
  onOpenAdminMonitor,
  onOpenFirebaseGuide,
  onLoginAccount,
  onLogoutAccount,
  selectedMode,
  onSelectMode,
  onCreateRoom,
  onJoinRoom,
  onOpenCinemaCut,
  onOpenShop,
  onOpenEmotes,
  onOpenHudCustomizer,
  onOpenFriends,
  onOpenLeaderboard,
  friendBadgeCount = 0,
  stagePaused = false,
  onOpenTutorial,
  tutorialCompleted = false,
  tsbOnlineCount = 0,
  onJoinTsb,
}) => {
  const effectiveName =
    cloudUser?.displayName || account?.username || guestSession?.displayName || initialName || 'Fighter';
  const [name, setName] = useState(effectiveName);
  const [fallbackInput, setFallbackInput] = useState('');
  const [showFallbackForm, setShowFallbackForm] = useState(false);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [loginAttention, setLoginAttention] = useState(false);
  const [localFighterId, setLocalFighterId] = useState<FighterId>(
    controlledFighterId ?? cloudUser?.favoriteFighter ?? 'jm'
  );
  const [previewEmote, setPreviewEmote] = useState<EmoteId | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);
  const [stageCallout, setStageCallout] = useState<{ key: number; text: string; color: string } | null>(
    null
  );
  const calloutTimerRef = useRef<number | null>(null);

  const [launchTransition, setLaunchTransition] = useState<string | null>(null);

  const activeFighterId = controlledFighterId ?? localFighterId;
  const setFighterId = (fid: FighterId) => {
    setLocalFighterId(fid);
    onChangePreviewFighter?.(fid);
  };

  useEffect(() => {
    if (cloudUser?.displayName) {
      setName(cloudUser.displayName);
    } else if (account?.username) {
      setName(account.username);
    } else if (guestSession?.displayName) {
      setName(guestSession.displayName);
    }
  }, [cloudUser?.displayName, account?.username, guestSession?.displayName]);

  useEffect(() => {
    return () => {
      if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
    };
  }, []);

  const triggerCallout = (text: string, color: string) => {
    if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
    const key = Date.now() + Math.random();
    setStageCallout({ key, text, color });
    calloutTimerRef.current = window.setTimeout(() => {
      setStageCallout(null);
    }, 1150);
  };

  const handleAction = (
    fn: () => void,
    tryWholeScreen = false,
    sfx: 'uiClick' | 'uiSelect' | 'transitionWhoosh' | 'loginSuccess' = 'uiClick',
    loadingLabel?: string
  ) => {
    soundEngine.unlock();
    soundEngine.play(sfx);
    if (tryWholeScreen) {
      void enterFullscreenOncePerSession(true);
    }
    if (loadingLabel) {
      setLaunchTransition(loadingLabel);
    }
    setTimeout(() => {
      fn();
    }, 16);
  };

  const handleFallbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = fallbackInput.trim();
    if (!clean) return;
    soundEngine.unlock();
    soundEngine.play('loginSuccess');
    onLoginAccount(clean);
    setShowFallbackForm(false);
  };

  const previewSpec = FIGHTER_BY_ID[activeFighterId];
  const equippedPreviewSkin: SkinId =
    cloudUser?.equippedSkins?.[activeFighterId] ??
    (isSkinUnlocked(unlockedSkins, activeFighterId, previewSkinId) ? previewSkinId : 'classic');
  const activePalette = resolveSkinVfxPalette(activeFighterId, equippedPreviewSkin);
  const activePrimaryCss = toCssHex(activePalette.primaryHex);
  const previewSkinMeta = getFighterSkinMeta(activeFighterId, equippedPreviewSkin);

  const selectPreviewFighter = (fid: FighterId) => {
    if (fid === activeFighterId) {
      triggerAuraBurst();
      return;
    }
    soundEngine.unlock();
    soundEngine.play('uiSelect');
    setPreviewEmote(null);
    setFighterId(fid);
    const lines = FIGHTER_CALLOUTS[fid];
    const pal = resolveSkinVfxPalette(fid, cloudUser?.equippedSkins?.[fid] ?? 'classic');
    triggerCallout(lines[0], toCssHex(pal.primaryHex));
  };

  const cyclePreviewFighter = (dir: -1 | 1) => {
    const idx = Math.max(0, FIGHTERS.findIndex((f) => f.id === activeFighterId));
    const next = FIGHTERS[(idx + dir + FIGHTERS.length) % FIGHTERS.length];
    selectPreviewFighter(next.id);
  };

  const triggerAuraBurst = () => {
    soundEngine.unlock();
    soundEngine.play('uiSelect');
    setPreviewEmote(null);
    setPulseSeq((s) => s + 1);
    const lines = FIGHTER_CALLOUTS[activeFighterId];
    const pick = lines[Math.floor(Math.random() * lines.length)];
    triggerCallout(pick, activePrimaryCss);
  };

  const handleStageEmote = (emoteId: EmoteId) => {
    soundEngine.unlock();
    soundEngine.play('uiSelect');
    if (previewEmote === emoteId) {
      setPreviewEmote(null);
      setStageCallout(null);
      return;
    }
    setPreviewEmote(emoteId);
    const em = EMOTE_BY_ID[emoteId];
    if (em) {
      triggerCallout(em.calloutText, em.accentHex);
    }
  };

  const handleSkinSwatchClick = (sid: SkinId) => {
    soundEngine.unlock();
    if (isSkinUnlocked(unlockedSkins, activeFighterId, sid)) {
      soundEngine.play('uiSelect');
      setPreviewEmote(null);
      setPulseSeq((s) => s + 1);
      onSelectPreviewSkin?.(activeFighterId, sid);
      const pal = resolveSkinVfxPalette(activeFighterId, sid);
      triggerCallout(SKIN_LABELS[sid].toUpperCase(), toCssHex(pal.primaryHex));
    } else {
      soundEngine.play('uiClick');
      onOpenShop(activeFighterId, sid);
    }
  };

  const uniqueQuickEmotes = useMemo(() => {
    const seen = new Set<EmoteId>();
    const out: EmoteId[] = [];
    for (const id of equippedEmotes) {
      if (!seen.has(id) && EMOTE_BY_ID[id]) {
        seen.add(id);
        out.push(id);
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [equippedEmotes]);

  const syncedCoins = (cloudUser?.coins ?? account?.coins ?? guestSession?.coins ?? 0) + bonusCoins;
  const isBanned = Boolean(cloudUser?.banned);
  const isGuest = Boolean(!cloudUser && !account && guestSession);
  const isSignedIn = isGuest || (isPlaceholderConfig ? Boolean(cloudUser || account) : Boolean(cloudUser));
  const entryGate = canEnterArena({
    isPlaceholderConfig,
    hasCloudUser: Boolean(cloudUser),
    nameLocked: cloudUser ? Boolean(cloudUser.nameLocked) : undefined,
    hasLocalAccount: Boolean(account),
    isGuest,
    isBanned,
    connectionStatus,
  });

  const nudgeSignIn = () => {
    soundEngine.unlock();
    soundEngine.play('lockedError');
    setLoginAttention(true);
    setTimeout(() => setLoginAttention(false), 900);
  };

  return (
    <div className="fixed inset-0 w-full h-full bg-[#cfd9e6] text-slate-900 flex flex-col justify-between overflow-hidden select-none animate-screen-enter">
      {/* Instant Launch Transition Loading Overlay */}
      {launchTransition && (
        <div className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-md flex flex-col items-center justify-center gap-3 animate-fade-in pointer-events-auto">
          <div className="w-12 h-12 rounded-full border-4 border-amber-400 border-t-transparent animate-spin" />
          <div className="font-manga text-xl sm:text-2xl tracking-widest text-amber-300">
            {launchTransition}
          </div>
          <div className="text-xs font-display font-bold text-sky-200">
            Preparing 3D Arena & Fighters...
          </div>
        </div>
      )}

      {/* Dynamic Aura-Tinted Studio Spotlight Backdrop (Full Bleed Edge-to-Edge) */}
      <div
        className="pointer-events-none fixed inset-0 transition-all duration-500"
        style={{
          background: `radial-gradient(ellipse 68% 60% at 50% 42%, ${activePrimaryCss}38, rgba(219, 228, 240, 0.72) 52%, rgba(169, 184, 206, 0.96) 100%)`,
        }}
      />
      <div
        className="pointer-events-none fixed inset-0 opacity-30"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(15,23,42,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.05) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse at center, black 35%, transparent 78%)',
        }}
      />

      {/* Full-Viewport Interactive 3D Fighter Stage */}
      <div className="fixed inset-0 z-0 pointer-events-auto">
        <TekkenStagePreview
          fighterId={activeFighterId}
          skinId={equippedPreviewSkin}
          emoteId={previewEmote}
          pulseSeq={pulseSeq}
          variant="semi-light"
          interactive
          paused={stagePaused}
          onTapFighter={triggerAuraBurst}
        />
      </div>

      {/* Live Manga Callout Pop above Stage */}
      {stageCallout && (
        <div
          key={stageCallout.key}
          className="pointer-events-none fixed left-1/2 top-[22%] sm:top-[20%] z-10 animate-callout"
        >
          <div
            className="px-3.5 py-1 rounded-xl bg-white/95 border-2 font-manga text-lg sm:text-2xl tracking-wider shadow-lg whitespace-nowrap"
            style={{
              borderColor: stageCallout.color,
              color: '#0f172a',
              textShadow: `0 1px 0 ${stageCallout.color}44`,
            }}
          >
            {stageCallout.text}
          </div>
        </div>
      )}

      {/* TOP HUD BAR: Two compact clean lines on narrow portrait (< sm), single sleek bar on sm+ */}
      <header className="relative z-20 w-full max-w-7xl mx-auto px-2 sm:px-5 pt-1.5 sm:pt-3 safe-area-top safe-area-x flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 shrink-0 pointer-events-none">
        <div className="flex items-center justify-between gap-1.5 w-full sm:w-auto min-w-0">
          {/* Left: Avatar + Coins + Guest Link */}
          <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
            {cloudUser?.photoURL ? (
              <img
                src={cloudUser.photoURL}
                alt={cloudUser.displayName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl border border-amber-500/60 object-cover shrink-0 shadow-sm"
              />
            ) : (
              <div
                className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl text-slate-950 font-display font-bold text-[10px] sm:text-sm flex items-center justify-center shrink-0 shadow-sm border border-white/70"
                style={{ backgroundColor: activePrimaryCss }}
              >
                {effectiveName.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1 min-w-0">
                <span className="font-display font-bold text-[11px] sm:text-sm text-slate-950 truncate max-w-[96px] sm:max-w-[155px]">
                  {effectiveName}
                </span>
                {isAdmin && (
                  <span className="hidden sm:inline text-[9px] font-display font-bold uppercase tracking-wider text-amber-700 shrink-0">
                    Admin
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 mt-0.5 text-[9.5px] sm:text-[11px] font-mono-num">
                <button
                  type="button"
                  data-testid={isGuest ? 'guest-coins-badge' : 'account-coins'}
                  onClick={() => handleAction(() => onOpenShop(activeFighterId, equippedPreviewSkin), false, 'uiSelect')}
                  className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 py-0.5 rounded-md bg-white/88 border border-amber-400/70 text-amber-800 hover:bg-white font-bold cursor-pointer whitespace-nowrap shadow-xs"
                  title="Open Shop"
                >
                  <Coins className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-600 shrink-0" />
                  <span>{syncedCoins.toLocaleString()}</span>
                  <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-amber-700" />
                </button>

                {cloudUser ? (
                  <span className="hidden lg:inline text-slate-700 font-semibold whitespace-nowrap">
                    {cloudUser.wins}W·{cloudUser.losses}L·{cloudUser.totalKOs}KO
                  </span>
                ) : isGuest ? (
                  <button
                    type="button"
                    data-testid="link-google-btn"
                    disabled={authLoading}
                    onClick={() => handleAction(onGoogleSignIn, false, 'uiSelect')}
                    title="Link Google (+1,000 Coins)"
                    aria-label="Link Google Account (+1,000 Coins)"
                    className="sm:hidden text-[9px] font-display font-bold text-sky-700 hover:text-sky-600 underline cursor-pointer whitespace-nowrap"
                  >
                    +1k
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Right Utility Controls shown here on Mobile Row 1 (hidden on sm+, moved to flex end below) */}
          <div className="pointer-events-auto flex sm:hidden items-center gap-1 shrink-0">
            <MusicToggleButton compact variant="semi-light" />
            <FullscreenControls compact variant="light" lockLandscape />
            {cloudUser ? (
              <button
                type="button"
                onClick={() => handleAction(onGoogleSignOut)}
                title="Sign Out"
                className="ui-interactive min-h-[30px] px-1.5 rounded-lg bg-white/90 border border-slate-300/90 text-slate-800 flex items-center justify-center cursor-pointer shadow-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : account ? (
              <button
                type="button"
                onClick={() => handleAction(onLogoutAccount)}
                title="Log Out"
                className="ui-interactive min-h-[30px] px-1.5 rounded-lg bg-white/90 border border-slate-300/90 text-slate-800 flex items-center justify-center cursor-pointer shadow-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : isGuest && onExitGuestToLogin ? (
              <button
                type="button"
                onClick={() => handleAction(onExitGuestToLogin)}
                title="Switch Account"
                className="ui-interactive min-h-[30px] px-1.5 rounded-lg bg-white/90 border border-slate-300/90 text-slate-800 flex items-center justify-center cursor-pointer shadow-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Center: Clean Icon-Above-Label Nav Tabs (Row 2 on < sm, inline center on sm+) */}
        <nav className="pointer-events-auto flex items-center justify-around sm:justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-0 py-0.5 sm:py-0 rounded-xl bg-white/80 sm:bg-transparent border border-slate-300/80 sm:border-0 shadow-xs sm:shadow-none shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.play('uiClick');
              triggerAuraBurst();
            }}
            className="relative min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-3 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-slate-950 cursor-pointer whitespace-nowrap"
          >
            <Home className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-amber-600" />
            <span className="text-[8px] sm:text-[10px] font-display font-bold leading-none">Stage</span>
            <span className="absolute bottom-0 inset-x-1 h-0.5 rounded-full bg-amber-500" />
          </button>

          <button
            type="button"
            data-testid="open-shop-btn"
            onClick={() => handleAction(() => onOpenShop(activeFighterId, equippedPreviewSkin), false, 'uiSelect')}
            className="ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-3 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px]" />
            <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">Shop</span>
          </button>

          <button
            type="button"
            data-testid="open-emotes-btn"
            onClick={() => handleAction(() => (onOpenEmotes ?? onOpenShop)(), false, 'uiSelect')}
            className="ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-3 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-slate-700 hover:text-pink-700 cursor-pointer whitespace-nowrap"
            title="Emotes"
          >
            <Smile className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-pink-600" />
            <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">Emotes</span>
          </button>

          {onOpenFriends && (
            <button
              type="button"
              data-testid="open-friends-btn"
              onClick={() => handleAction(onOpenFriends, false, 'uiSelect')}
              className="relative ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-slate-700 hover:text-sky-700 cursor-pointer whitespace-nowrap"
              title="Friends & Match Invites"
            >
              <Users className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-sky-600" />
              <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">Friends</span>
              {friendBadgeCount > 0 && (
                <span className="absolute -top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-rose-500 text-white font-mono-num text-[8px] font-black flex items-center justify-center shadow-xs">
                  {friendBadgeCount}
                </span>
              )}
            </button>
          )}

          {onOpenLeaderboard && (
            <button
              type="button"
              data-testid="open-leaderboard-btn"
              onClick={() => handleAction(onOpenLeaderboard, false, 'uiSelect')}
              className="ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-slate-700 hover:text-amber-700 cursor-pointer whitespace-nowrap"
              title="Global Leaderboard"
            >
              <Trophy className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-amber-600" />
              <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">Ranks</span>
            </button>
          )}

          {onOpenHudCustomizer && (
            <button
              type="button"
              data-testid="open-hud-customizer-btn"
              onClick={() => handleAction(onOpenHudCustomizer, false, 'uiSelect')}
              className="ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap"
              title="HUD Layout"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] text-sky-600" />
              <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">HUD</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleAction(onOpenCinemaCut, false, 'transitionWhoosh')}
            className="flex ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-0.5 sm:py-1 flex-col items-center justify-center gap-0.5 text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap"
          >
            <Film className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px]" />
            <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">Cinema</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              data-testid="admin-monitor-btn"
              onClick={() => handleAction(onOpenAdminMonitor)}
              className="ui-interactive min-h-[30px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-0.5 sm:py-1 flex flex-col items-center justify-center gap-0.5 text-amber-700 hover:text-amber-600 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px]" />
              <span className="text-[8px] sm:text-[10px] font-display font-semibold leading-none">Admin</span>
            </button>
          )}
        </nav>

        {/* Desktop / Tablet (sm+) Right Controls */}
        <div className="hidden sm:flex pointer-events-auto items-center gap-1.5 shrink-0">
          <MusicToggleButton compact variant="semi-light" />

          <button
            type="button"
            data-testid="firebase-guide-btn"
            onClick={() => handleAction(onOpenFirebaseGuide)}
            title="Cloud Setup"
            className="ui-interactive min-h-[36px] px-2 rounded-lg bg-white/90 hover:bg-white border border-slate-300/90 text-slate-800 flex items-center gap-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap shadow-xs"
          >
            <KeyRound className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="hidden xl:inline">Cloud</span>
          </button>

          <FullscreenControls compact variant="light" lockLandscape />

          {cloudUser ? (
            <button
              type="button"
              onClick={() => handleAction(onGoogleSignOut)}
              title="Sign Out"
              className="ui-interactive min-h-[36px] px-2 rounded-lg bg-white/90 hover:bg-rose-50 border border-slate-300/90 text-slate-800 hover:text-rose-700 flex items-center gap-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap shadow-xs"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Exit</span>
            </button>
          ) : account ? (
            <button
              type="button"
              onClick={() => handleAction(onLogoutAccount)}
              title="Log Out"
              className="ui-interactive min-h-[36px] px-2 rounded-lg bg-white/90 hover:bg-rose-50 border border-slate-300/90 text-slate-800 hover:text-rose-700 flex items-center gap-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap shadow-xs"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Exit</span>
            </button>
          ) : isGuest && onExitGuestToLogin ? (
            <button
              type="button"
              onClick={() => handleAction(onExitGuestToLogin)}
              title="Switch Account"
              className="ui-interactive min-h-[36px] px-2 rounded-lg bg-white/90 hover:bg-white border border-slate-300/90 text-slate-800 flex items-center gap-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap shadow-xs"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Switch</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* MIDDLE FLOATING INTERACTION LAYER: Open 3D Stage Center + Tactile Edge Toys */}
      <div className="relative z-10 w-full max-w-7xl mx-auto px-2 sm:px-5 safe-area-x flex-1 min-h-0 flex items-center justify-between gap-2 py-0.5 pointer-events-none">
        {/* Left Edge Dock: Compact Pose Burst + Quick Emote Buttons */}
        <div className="pointer-events-auto flex flex-col items-start gap-1 shrink-0">
          <button
            type="button"
            data-testid="stage-pose-btn"
            onClick={triggerAuraBurst}
            title="Aura Pose"
            className="ui-interactive min-h-[28px] sm:min-h-[38px] px-2 sm:px-2.5 rounded-lg sm:rounded-xl bg-white/90 hover:bg-white border border-slate-300/90 shadow-sm flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" style={{ color: activePrimaryCss }} />
            <span className="font-display font-bold text-[9px] sm:text-[11px] text-slate-900">Pose</span>
          </button>

          <div className="flex flex-col gap-1">
            {uniqueQuickEmotes.map((emoteId) => {
              const em = EMOTE_BY_ID[emoteId];
              const isPlaying = previewEmote === emoteId;
              return (
                <button
                  key={emoteId}
                  type="button"
                  data-testid={`stage-emote-${emoteId}`}
                  onClick={() => handleStageEmote(emoteId)}
                  title={em.name}
                  className={`ui-interactive min-h-[24px] sm:min-h-[34px] px-1.5 sm:px-2 rounded-lg sm:rounded-xl border shadow-xs flex items-center gap-1 cursor-pointer transition ${
                    isPlaying
                      ? 'bg-slate-900 text-white border-amber-400 scale-[1.03]'
                      : 'bg-white/88 hover:bg-white text-slate-800 border-slate-300/85'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0"
                    style={{ backgroundColor: em.accentHex }}
                  />
                  <span className="font-display font-bold text-[8px] sm:text-[10px] tracking-wide whitespace-nowrap">
                    {em.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Edge Dock (sm+): Compact Mode Icon Grid + Slim Tag & Join Strip */}
        <div className="hidden sm:flex flex-col items-end gap-1.5 sm:gap-2 w-[224px] md:w-[244px] lg:w-[260px] max-h-full overflow-y-auto no-scrollbar min-w-0 shrink-0 pointer-events-auto">
          {/* Mode Grid — Icon + Short Name Only (Zero Paragraphs) */}
          <div className="w-full rounded-2xl bg-white/90 border border-slate-300/90 p-1.5 md:p-2 shadow-md">
            <div className="flex items-center justify-between px-0.5 mb-1">
              <span className="text-[10px] font-display font-bold uppercase tracking-wider text-slate-600">
                Mode
              </span>
              <span className="text-[10px] font-mono-num font-bold text-amber-700">
                {GAME_MODE_BY_ID[selectedMode]?.playersHint}
              </span>
            </div>

            <div data-testid="lobby-mode-selector" className="grid grid-cols-2 gap-1">
              {GAME_MODES.map((gm) => {
                const active = selectedMode === gm.id;
                const Icon = MODE_ICON_MAP[gm.id];
                return (
                  <button
                    key={gm.id}
                    type="button"
                    data-testid={`lobby-mode-${gm.id}`}
                    onClick={() => handleAction(() => onSelectMode(gm.id), false, 'uiSelect')}
                    className={`ui-interactive min-h-[30px] md:min-h-[32px] px-1.5 py-1 rounded-lg border text-[9px] md:text-[10px] font-display font-bold uppercase tracking-tight cursor-pointer flex items-center gap-1 truncate ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-xs'
                        : 'bg-slate-100/85 hover:bg-white text-slate-700 border-slate-300/80'
                    }`}
                  >
                    <Icon className="w-3 h-3 md:w-3.5 md:h-3.5 shrink-0" />
                    <span className="truncate">{gm.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {onJoinTsb && (
              <button
                type="button"
                data-testid="tsb-battlegrounds-btn"
                disabled={!isSignedIn || isBanned}
                onClick={() =>
                  handleAction(
                    () => onJoinTsb(name),
                    true,
                    'transitionWhoosh',
                    'ENTERING TSB BATTLEGROUNDS...'
                  )
                }
                className="ui-interactive btn-shimmer mt-1.5 w-full rounded-xl bg-slate-950 hover:bg-slate-900 disabled:opacity-45 border border-emerald-400/80 px-2.5 py-2 text-left text-white shadow-md cursor-pointer transition"
              >
                <div className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-display font-extrabold text-[11px] tracking-wide text-amber-300 uppercase whitespace-nowrap">
                    TSB BATTLEGROUNDS
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 font-mono-num font-bold text-[9px] text-emerald-300 whitespace-nowrap">
                    ONLINE IN TSB: {tsbOnlineCount}
                  </span>
                  <span className="text-[9px] font-semibold text-slate-300 whitespace-nowrap">
                    Instant · 3s Respawn
                  </span>
                </div>
              </button>
            )}
          </div>

          {/* Slim Fighter Tag & Room Code Strip */}
          <div
            data-testid="account-panel"
            className={`w-full rounded-2xl bg-white/90 border p-2 shadow-md space-y-1.5 transition ${
              loginAttention ? 'border-amber-500 ring-2 ring-amber-400/50' : 'border-slate-300/90'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 h-8 px-2 rounded-lg border focus-within:border-amber-500 ${
                cloudUser ? 'bg-slate-100 border-slate-300' : 'bg-white border-slate-300'
              }`}
              title={cloudUser ? 'Permanent account name (locked)' : undefined}
            >
              {cloudUser ? (
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              ) : (
                <UserRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <input
                id="player-name"
                type="text"
                maxLength={20}
                disabled={!isSignedIn}
                readOnly={Boolean(cloudUser)}
                value={cloudUser ? cloudUser.displayName.slice(0, 20) : name}
                onChange={(e) => {
                  if (!cloudUser) setName(e.target.value.slice(0, 20));
                }}
                placeholder={isSignedIn ? 'Fighter Tag' : 'Sign in...'}
                aria-label="Fighter Tag"
                className={`w-full min-w-0 bg-transparent text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-none disabled:opacity-50 ${
                  cloudUser ? 'cursor-not-allowed text-slate-800' : ''
                }`}
              />
            </div>

            <div className="flex items-center gap-1 min-w-0">
              <div className="flex items-center gap-1 w-[74px] md:w-[82px] shrink-0 h-8 px-1.5 rounded-lg bg-white border border-slate-300 focus-within:border-sky-500">
                <Hash className="w-3 h-3 text-slate-400 shrink-0" />
                <input
                  type="text"
                  maxLength={4}
                  disabled={!isSignedIn}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="CODE"
                  aria-label="Room Code"
                  className="w-full min-w-0 bg-transparent text-center font-mono-num text-xs font-bold tracking-widest text-amber-700 placeholder-slate-400 focus:outline-none uppercase disabled:opacity-50"
                />
              </div>

              <button
                type="button"
                data-testid="join-room-btn"
                disabled={!entryGate.allowed || roomCode.length < 4}
                onClick={() => handleAction(() => onJoinRoom(roomCode, name), true, 'transitionWhoosh')}
                className="ui-interactive btn-shimmer flex-1 min-w-0 h-8 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-display font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {!isSignedIn && <Lock className="w-3 h-3 shrink-0" />}
                <span>JOIN</span>
              </button>
            </div>

            {isGuest && (
              <button
                type="button"
                data-testid="panel-link-google-btn"
                disabled={authLoading}
                onClick={() => handleAction(onGoogleSignIn, false, 'uiSelect')}
                className="ui-interactive w-full h-7 px-2 rounded-lg bg-amber-400/25 hover:bg-amber-400/40 border border-amber-500/50 text-amber-900 font-display font-bold text-[10px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Coins className="w-3 h-3 text-amber-600 shrink-0" />
                <span>{authLoading ? 'Linking...' : 'Link Google +1,000'}</span>
              </button>
            )}

            {!isSignedIn && (
              <div className="space-y-1 pt-1 border-t border-slate-200">
                <button
                  type="button"
                  data-testid="google-signin-btn"
                  disabled={authLoading}
                  onClick={() => handleAction(onGoogleSignIn, false, 'uiSelect')}
                  className="ui-interactive w-full h-8 px-2 rounded-lg bg-amber-400 text-slate-950 font-display font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>{authLoading ? 'Signing in...' : 'Sign in Google'}</span>
                </button>
                {isPlaceholderConfig && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowFallbackForm((v) => !v)}
                      className="w-full text-[10px] text-amber-700 underline cursor-pointer"
                    >
                      Local account
                    </button>
                    {showFallbackForm && (
                      <form onSubmit={handleFallbackSubmit} className="flex gap-1">
                        <input
                          type="text"
                          maxLength={14}
                          value={fallbackInput}
                          onChange={(e) => setFallbackInput(e.target.value)}
                          placeholder="Username"
                          className="flex-1 min-w-0 h-7 px-2 rounded bg-white border border-slate-300 text-xs text-slate-900"
                        />
                        <button
                          type="submit"
                          className="h-7 px-2 rounded bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <LogIn className="w-3 h-3" />
                        </button>
                      </form>
                    )}
                  </>
                )}
                <div
                  data-testid="mandatory-login-banner"
                  onClick={nudgeSignIn}
                  className="rounded-lg bg-amber-100 border border-amber-300 px-2 py-1 text-[10px] text-amber-900 cursor-pointer text-center font-semibold"
                >
                  Sign in required
                </div>
              </div>
            )}
          </div>

          {(authError || errorMessage || isBanned) && (
            <div className="w-full rounded-xl bg-rose-50/95 border border-rose-300 px-2.5 py-1.5 text-[10px] text-rose-700 font-medium shadow-md flex items-center gap-1.5">
              {isBanned && <Ban className="w-3.5 h-3.5 shrink-0" />}
              <span className="line-clamp-2">
                {isBanned ? 'Account suspended.' : authError || errorMessage}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM INTERACTIVE DOCK: Compact Mobile Proportions & Zero Clipping */}
      <footer className="relative z-20 w-full max-w-7xl mx-auto px-2 sm:px-5 pb-1.5 sm:pb-3 safe-area-bottom safe-area-x flex flex-col gap-1 sm:gap-1.5 shrink-0 pointer-events-none">
        {(authError || errorMessage || isBanned) && (
          <div className="sm:hidden pointer-events-auto rounded-lg bg-rose-50/95 border border-rose-300 px-2 py-1 text-[9.5px] text-rose-700 font-medium truncate">
            {isBanned ? 'Account suspended.' : authError || errorMessage}
          </div>
        )}

        {/* Interactive Fighter Roster + Always-Visible Live Skin Swatch Dock */}
        <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-2 pointer-events-auto">
          <div className="flex items-center gap-1 sm:gap-1.5 max-w-full min-w-0">
            <div className="flex items-center gap-0.5 sm:gap-1 px-1 sm:px-1.5 py-0.5 sm:py-1 rounded-xl sm:rounded-2xl bg-white/92 border border-slate-300/90 shadow-sm min-w-0 overflow-x-auto no-scrollbar">
              <button
                type="button"
                aria-label="Previous Fighter"
                onClick={() => cyclePreviewFighter(-1)}
                className="w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <div className="flex items-center gap-0.5 sm:gap-1">
                {FIGHTERS.map((f) => {
                  const selected = f.id === activeFighterId;
                  const fPal = resolveSkinVfxPalette(f.id, cloudUser?.equippedSkins?.[f.id] ?? 'classic');
                  return (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={`lobby-fighter-${f.id}`}
                      onClick={() => selectPreviewFighter(f.id)}
                      className={`ui-interactive h-6 sm:h-7 px-1.5 sm:px-2 rounded-md sm:rounded-lg border text-[9px] sm:text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-slate-900 text-white border-amber-400 shadow-xs'
                          : 'bg-slate-100/80 hover:bg-white text-slate-700 border-slate-300/80'
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0"
                        style={{ backgroundColor: toCssHex(fPal.primaryHex) }}
                      />
                      <span>{f.name}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label="Next Fighter"
                onClick={() => cyclePreviewFighter(1)}
                className="w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>

            {/* 3 Live Skin Tier Color Swatches — Always Visible Outside Scroll Strip */}
            <div
              className="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-xl sm:rounded-2xl bg-white/92 border border-slate-300/90 shadow-sm shrink-0"
              title={previewSkinMeta.name}
            >
              {SKIN_ORDER.map((sid) => {
                const sPal = resolveSkinVfxPalette(activeFighterId, sid);
                const unlocked = isSkinUnlocked(unlockedSkins, activeFighterId, sid);
                const active = equippedPreviewSkin === sid;
                return (
                  <button
                    key={sid}
                    type="button"
                    data-testid={`lobby-skin-${sid}`}
                    onClick={() => handleSkinSwatchClick(sid)}
                    title={`${SKIN_LABELS[sid]}${unlocked ? '' : ' (Unlock in Shop)'}`}
                    className={`relative w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 cursor-pointer transition flex items-center justify-center ${
                      active ? 'border-slate-950 scale-110 shadow-xs' : 'border-white/90 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: toCssHex(sPal.primaryHex) }}
                  >
                    {!unlocked && <Lock className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-slate-950 drop-shadow-xs" />}
                  </button>
                );
              })}
              <span className="hidden lg:inline text-[10px] font-display font-bold text-slate-700 pl-0.5 whitespace-nowrap">
                {previewSpec.name} · {previewSkinMeta.name}
              </span>
            </div>
          </div>

          {/* Subtle Live Sync Status */}
          <div className="hidden lg:flex items-center gap-2 text-[10px] font-mono-num text-slate-700 bg-white/80 px-2.5 py-1 rounded-lg border border-slate-300/70">
            <span>
              {connectionStatus === 'connected'
                ? `Online${pingMs !== null ? ` · ${pingMs}ms` : ''}`
                : connectionStatus === 'connecting'
                ? 'Connecting...'
                : 'Offline'}
            </span>
          </div>
        </div>

        {/* Narrow Portrait (< sm) Compact Mode Pills + Name/Room Row */}
        <div className="sm:hidden pointer-events-auto flex flex-col gap-1 rounded-xl bg-white/92 border border-slate-300/90 p-1.5 shadow-sm">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {GAME_MODES.map((gm) => {
              const active = selectedMode === gm.id;
              const Icon = MODE_ICON_MAP[gm.id];
              return (
                <button
                  key={gm.id}
                  type="button"
                  data-testid={`mobile-mode-${gm.id}`}
                  onClick={() => handleAction(() => onSelectMode(gm.id), false, 'uiSelect')}
                  className={`shrink-0 h-6 px-1.5 rounded-md border text-[9px] font-display font-bold uppercase flex items-center gap-1 cursor-pointer ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-500'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  <Icon className="w-2.5 h-2.5 shrink-0" />
                  <span>{gm.shortLabel}</span>
                </button>
              );
            })}
            {onJoinTsb && (
              <button
                type="button"
                data-testid="mobile-tsb-battlegrounds-btn"
                disabled={!isSignedIn || isBanned}
                onClick={() =>
                  handleAction(
                    () => onJoinTsb(name),
                    true,
                    'transitionWhoosh',
                    'ENTERING TSB BATTLEGROUNDS...'
                  )
                }
                className="shrink-0 h-6 px-2 rounded-md bg-slate-950 border border-emerald-400 text-amber-300 text-[9px] font-display font-extrabold uppercase flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                <Zap className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                <span>TSB ({tsbOnlineCount})</span>
              </button>
            )}
          </div>

          {isSignedIn ? (
            <div className="flex items-center gap-1 min-w-0">
              <input
                type="text"
                data-testid="mobile-player-name"
                maxLength={20}
                readOnly={Boolean(cloudUser)}
                value={cloudUser ? cloudUser.displayName.slice(0, 20) : name}
                onChange={(e) => {
                  if (!cloudUser) setName(e.target.value.slice(0, 20));
                }}
                placeholder="Tag"
                aria-label="Arena Fighter Tag"
                className={`flex-1 min-w-0 h-7 px-2 rounded-md border border-slate-300 text-[11px] font-semibold placeholder-slate-400 focus:outline-none focus:border-amber-500 ${
                  cloudUser ? 'bg-slate-100 text-slate-800 cursor-not-allowed' : 'bg-white text-slate-900'
                }`}
              />
              <input
                type="text"
                maxLength={4}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="CODE"
                aria-label="Room Code"
                className="w-14 shrink-0 h-7 px-1 rounded-md bg-white border border-slate-300 text-center font-mono-num text-[11px] font-bold tracking-widest text-amber-700 placeholder-slate-400 focus:outline-none focus:border-sky-500 uppercase"
              />
              <button
                type="button"
                data-testid="mobile-join-room-btn"
                disabled={!entryGate.allowed || roomCode.length < 4}
                onClick={() => handleAction(() => onJoinRoom(roomCode, name), true, 'transitionWhoosh')}
                className="ui-interactive shrink-0 h-7 px-2.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-display font-bold text-[10px] cursor-pointer whitespace-nowrap"
              >
                JOIN
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={authLoading}
                onClick={() => handleAction(onGoogleSignIn, false, 'uiSelect')}
                className="ui-interactive flex-1 h-7 px-2 rounded-md bg-amber-400 text-slate-950 font-display font-bold text-[10px] cursor-pointer truncate"
              >
                {authLoading ? 'Signing in...' : 'Sign in with Google'}
              </button>
              {isPlaceholderConfig && (
                <button
                  type="button"
                  onClick={() => handleAction(() => onLoginAccount('Fighter'), false, 'loginSuccess')}
                  className="ui-interactive h-7 px-2 rounded-md bg-slate-800 text-white font-display font-bold text-[10px] cursor-pointer whitespace-nowrap"
                >
                  Quick Start
                </button>
              )}
            </div>
          )}
        </div>

        {/* Primary Launch Bar */}
        <div className="w-full flex items-center justify-end gap-1 sm:gap-2.5 pointer-events-auto">
          <div className="mr-auto text-[9px] sm:text-[10px] font-mono-num text-slate-700 bg-white/80 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg border border-slate-300/70">
            <span data-testid="app-version">v{appVersion}</span>
          </div>

          <button
            type="button"
            data-testid="vs-bot-btn"
            data-start="true"
            disabled={!entryGate.allowed}
            onClick={() =>
              handleAction(
                () => onCreateRoom(name, { isSoloPractice: true, gameMode: selectedMode }),
                true,
                'transitionWhoosh',
                'ENTERING VS. BOT ARENA...'
              )
            }
            className="ui-interactive min-h-[34px] sm:min-h-[46px] px-2.5 sm:px-4 rounded-lg sm:rounded-xl bg-white/92 hover:bg-white disabled:opacity-45 border border-slate-300/90 text-slate-900 font-display font-bold text-[11px] sm:text-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
          >
            <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 shrink-0" />
            <span>Vs. Bot</span>
          </button>

          <button
            type="button"
            data-testid="training-area-btn"
            disabled={!entryGate.allowed}
            onClick={() =>
              handleAction(
                () => onCreateRoom(name, { isTrainingMode: true }),
                true,
                'transitionWhoosh',
                'LOADING TRAINING DOJO...'
              )
            }
            className="ui-interactive min-h-[34px] sm:min-h-[46px] px-2.5 sm:px-4 rounded-lg sm:rounded-xl bg-white/92 hover:bg-white disabled:opacity-45 border border-emerald-400/70 text-emerald-700 font-display font-bold text-[11px] sm:text-sm flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
          >
            <Gamepad2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Training</span>
          </button>

          {onOpenTutorial && (
            <button
              type="button"
              data-testid="open-tutorial-btn"
              onClick={() => handleAction(onOpenTutorial, false, 'uiSelect')}
              className="ui-interactive min-h-[34px] sm:min-h-[46px] px-2.5 sm:px-3.5 rounded-lg sm:rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-900 font-display font-bold text-[11px] sm:text-sm flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shadow-sm"
              title="Interactive Tutorial (+5k Coins)"
            >
              <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 shrink-0" />
              <span>{tutorialCompleted ? 'Tutorial' : 'Tutorial (+5k)'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="create-room-btn"
            disabled={!entryGate.allowed}
            onClick={() =>
              handleAction(
                () => onCreateRoom(name, { gameMode: selectedMode }),
                true,
                'transitionWhoosh',
                'MATCHMAKING & ENTERING ARENA...'
              )
            }
            className="ui-interactive btn-shimmer flex-1 sm:flex-none min-h-[34px] sm:min-h-[46px] px-3 sm:px-7 rounded-lg sm:rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 border border-amber-500/80 text-slate-950 font-display font-bold text-xs sm:text-base tracking-wide flex items-center justify-center gap-1.5 sm:gap-2 shadow-[0_6px_18px_rgba(245,158,11,0.32)] cursor-pointer whitespace-nowrap"
          >
            {!isSignedIn ? <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> : <Swords className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
            <span>MATCH</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
