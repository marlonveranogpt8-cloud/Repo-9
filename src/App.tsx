import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AbilitySlot,
  ArenaSnapshot,
  ClientMessage,
  CombatEvent,
  CombatMoveType,
  FighterId,
  GameModeId,
  MapId,
  RoomChatMessage,
  RoomState,
  ServerMessage,
  SkinId,
  TrainingConfig,
  TsbDummyMode,
  TsbFrontDashStyle,
  AwakeningDebugAction,
} from './shared/gameData.ts';
import { AWAKENING_CONFIG } from './shared/awakeningConfig.ts';
import { resolveSkinVfxPalette } from './shared/skinVfxPalettes.ts';
import { CutsceneDirector } from './game/awakeningLogic.ts';
import { LocalRoomSession } from './game/localRoomClient.ts';
import { LobbyLanding } from './components/LobbyLanding.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { TekkenPickScreen } from './components/TekkenPickScreen.tsx';
import { MapVoteScreen } from './components/MapVoteScreen.tsx';
import {
  ArenaViewport,
  DamagePopup,
  HitFlashInfo,
  LocalControlState,
  OrbScreenIndicator,
  ScreenTintInfo,
  ScreenTintKind,
} from './components/ArenaViewport.tsx';
import { MobileCombatHUD } from './components/MobileCombatHUD.tsx';
import { TsbCombatHUD, type TsbDashDirection } from './components/TsbCombatHUD.tsx';
import { DomainCutInOverlay, type DomainCutInBanner } from './components/DomainCutInOverlay.tsx';
import { CutsceneOverlay } from './components/CutsceneOverlay.tsx';
import { AwakeningDebugPanel } from './components/AwakeningDebugPanel.tsx';
import { AdminMonitorModal } from './components/AdminMonitorModal.tsx';
import { CommandConsoleModal } from './components/CommandConsoleModal.tsx';
import { FirebaseSetupModal } from './components/FirebaseSetupModal.tsx';
import { SkinShopModal } from './components/SkinShopModal.tsx';
import { ScreenTransition } from './components/ScreenTransition.tsx';
import { HudCustomizerModal } from './components/HudCustomizerModal.tsx';
import { FriendsModal } from './components/FriendsModal.tsx';
import { LeaderboardModal } from './components/LeaderboardModal.tsx';
import { InviteToastBanner } from './components/InviteToastBanner.tsx';
import { PermanentNameModal } from './components/PermanentNameModal.tsx';
import { LandscapeLockGate } from './components/LandscapeLockGate.tsx';
import { TutorialModal } from './components/TutorialModal.tsx';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { prewarmCutscenePortraits } from './game/cutscenePortraitRenderer.ts';
import { janeCutsceneAudio, soundEngine } from './game/soundEngine.ts';
import { canEnterArena } from './game/userLogic.ts';
import { DOMAIN_CONFIGS } from './game/domainLogic.ts';
import { shouldThrottleUpdate } from './game/combatMath.ts';
import {
  type QualityPreset,
  canSendWsPayload,
  loadSavedQualityPreset,
  quantizeNetFloat,
  saveQualityPreset,
  shouldSendMovePacket,
  updateRttJitterSample,
} from './game/perfConfig.ts';
import { isSkinUnlocked, purchaseSkin } from './game/shopLogic.ts';
import { type AimPreviewState } from './game/vfxManager.ts';
import {
  type EmoteId,
  STARTER_EMOTE_IDS,
  assignEmoteWheelSlot,
  purchaseEmote,
  sanitizeEquippedEmotes,
  sanitizeUnlockedEmotes,
} from './shared/emotes.ts';
import { type CustomHudLayout, sanitizeHudLayout } from './shared/hudLayout.ts';
import {
  AccountStoreState,
  CoinRewardBreakdown,
  GuestSession,
  addAccountCoins,
  addGuestCoins,
  calculateMatchCoinReward,
  createGuestSession,
  getActiveAccount,
  loadAccountStore,
  loadGuestSession,
  loginOrCreateAccount,
  logoutAccount,
  recordGuestMatchReward,
  recordMatchReward,
  saveGuestSession,
  setAccountEquippedEmotes,
  setAccountHudLayout,
  setGuestEquippedEmotes,
  setGuestHudLayout,
  unlockAccountEmote,
  unlockAccountSkin,
  unlockGuestEmote,
  unlockGuestSkin,
} from './game/accountStore.ts';
import { auth, db, isFirebaseConfigPlaceholder, persistenceReadyPromise } from './firebase.ts';
import {
  CloudUserProfile,
  adminUpdateUserCoins,
  buildFallbackCloudProfile,
  claimPermanentNameInCloud,
  commitMatchResultToCloud,
  completeTutorialAndGrantCoins,
  equipEmotesInCloud,
  equipSkinInCloud,
  isAdminEmail,
  loadCachedCloudProfile,
  purchaseEmoteInCloud,
  purchaseSkinInCloud,
  saveCachedCloudProfile,
  saveHudLayoutInCloud,
  signInWithGoogleCloud,
  signOutCloudUser,
  subscribeOwnCloudUser,
  syncCloudPresence,
  upsertCloudUserOnLogin,
} from './game/firebaseUsers.ts';
import {
  type FriendRecord,
  type FriendRequestRecord,
  type LeaderboardEntry,
  type RoomInviteRecord,
  dismissAcceptedJoinRequest,
  lookupPlayerByPermanentName,
  removeFriendInCloud,
  respondToFriendRequest,
  respondToRoomInvite,
  sendFriendRequest,
  sendRoomInviteOrJoinRequest,
  subscribeFriendRequests,
  subscribeFriends,
  subscribeLeaderboard,
  subscribeRoomInvites,
} from './game/firebaseSocial.ts';

function formatReadableAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // fall through to raw message
    }
  }
  return raw || fallback;
}

const APP_VERSION = 31;

const SCREEN_TINT_STYLES: Record<ScreenTintKind, string> = {
  'high-noon-amber': 'radial-gradient(circle at 50% 42%, rgba(251, 191, 36, 0.26), rgba(180, 83, 9, 0.34) 75%)',
  'avalanche-red': 'radial-gradient(circle at 50% 48%, rgba(244, 63, 94, 0.22), rgba(127, 29, 29, 0.42) 78%)',
  'eclipse-vignette': 'radial-gradient(circle at 50% 50%, transparent 28%, rgba(15, 23, 42, 0.62) 86%)',
  'phantom-desat': 'radial-gradient(circle at 50% 50%, rgba(168, 85, 247, 0.16), rgba(15, 23, 42, 0.56) 82%)',
  'solar-white-gold': 'radial-gradient(circle at 50% 35%, rgba(254, 249, 195, 0.42), rgba(245, 158, 11, 0.24) 76%)',
  'pickup-emerald': 'radial-gradient(circle at 50% 50%, transparent 56%, rgba(16, 185, 129, 0.34) 100%)',
  'pickup-cyan': 'radial-gradient(circle at 50% 50%, transparent 56%, rgba(56, 189, 248, 0.34) 100%)',
  'pickup-crimson': 'radial-gradient(circle at 50% 50%, transparent 54%, rgba(244, 63, 94, 0.36) 100%)',
  'cryo-frost': 'radial-gradient(circle at 50% 50%, rgba(186, 230, 253, 0.14) 35%, rgba(56, 189, 248, 0.42) 100%)',
};

export default function App() {
  const [viewMode, setViewMode] = useState<'game' | 'cinema'>('game');
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState<string>('');
  const [snapshot, setSnapshot] = useState<ArenaSnapshot | null>(null);
  const [pendingEvents, setPendingEvents] = useState<CombatEvent[]>([]);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [lockOnEnabled, setLockOnEnabled] = useState<boolean>(true);
  const [cancelAimTriggerSeq, setCancelAimTriggerSeq] = useState<number>(0);
  const [damagePopups, setDamagePopups] = useState<DamagePopup[]>([]);
  const [hitFlash, setHitFlash] = useState<HitFlashInfo | null>(null);
  const [screenTint, setScreenTint] = useState<ScreenTintInfo | null>(null);
  const [orbIndicators, setOrbIndicators] = useState<OrbScreenIndicator[]>([]);
  const [selectedSkin, setSelectedSkin] = useState<SkinId>('classic');
  const [selectedMode, setSelectedMode] = useState<GameModeId>('classic');
  const [lobbyFighterId, setLobbyFighterId] = useState<FighterId>('jm');
  const [tsbOnlineCount, setTsbOnlineCount] = useState<number>(0);
  const [tsbShiftLock, setTsbShiftLock] = useState<boolean>(false);
  const [tsbFrontDashStyle, setTsbFrontDashStyle] = useState<TsbFrontDashStyle>(() => {
    try {
      return localStorage.getItem('koopal_tsb_front_dash') === 'pure_cartwheel'
        ? 'pure_cartwheel'
        : 'cartwheel_punch';
    } catch {
      return 'cartwheel_punch';
    }
  });
  const [showTsbHitboxes, setShowTsbHitboxes] = useState<boolean>(false);
  const [shopModal, setShopModal] = useState<{
    open: boolean;
    fighterId?: FighterId;
    skinId?: SkinId;
    tab?: 'skins' | 'emotes';
  }>({ open: false });
  const [debugOpen, setDebugOpen] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('debug') === '1'
  );
  const [commandOpen, setCommandOpen] = useState<boolean>(false);
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(() => loadSavedQualityPreset());
  const handleChangeQualityPreset = useCallback((next: QualityPreset) => {
    setQualityPreset(next);
    saveQualityPreset(next);
  }, []);

  // Cutscene master clock & Jane audio timeline refs
  const cutsceneIdRef = useRef<string | null>(null);
  const cutsceneDirectorRef = useRef<CutsceneDirector | null>(null);
  const cutsceneFallbackStartRef = useRef<number | null>(null);
  const cutsceneMusicActiveRef = useRef<boolean>(false);

  // Live unthrottled snapshot for Three.js + 12 FPS React HUD/Minimap throttle refs
  const liveSnapshotRef = useRef<ArenaSnapshot | null>(null);
  const lastHudSnapMsRef = useRef<number>(0);
  const lastCriticalSigRef = useRef<string>('');
  const lastObstaclesRef = useRef<NonNullable<ArenaSnapshot['obstacles']>>([]);
  const playerIdRef = useRef<string>(playerId);
  playerIdRef.current = playerId;
  const perfStatsRef = useRef<{ fps: number; frameTimeMs: number; drawCalls: number }>({
    fps: 60,
    frameTimeMs: 16.7,
    drawCalls: 0,
  });
  const pingMsRef = useRef<number | null>(null);
  const perfListenersRef = useRef<Set<() => void>>(new Set());
  const notifyPerfListeners = useCallback(() => {
    for (const fn of perfListenersRef.current) fn();
  }, []);
  const handlePerfStats = useCallback(
    (stats: { fps: number; frameTimeMs: number; drawCalls: number }) => {
      perfStatsRef.current = stats;
      notifyPerfListeners();
    },
    [notifyPerfListeners]
  );
  const subscribePerfStats = useCallback((fn: () => void) => {
    perfListenersRef.current.add(fn);
    return () => {
      perfListenersRef.current.delete(fn);
    };
  }, []);

  // Room Chat & Screen Transition Curtain State
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const chatOpenRef = useRef<boolean>(false);
  chatOpenRef.current = chatOpen;
  const [screenTrans, setScreenTrans] = useState<{
    key: number;
    label: string;
    sublabel?: string;
    accentHex?: string;
  }>({ key: 0, label: 'KOOPAL CLASH' });

  // Firebase Auth + Firestore Cloud Profile State (hydrates synchronously if session exists)
  const isPlaceholderConfig = isFirebaseConfigPlaceholder();
  const [cloudUser, setCloudUser] = useState<CloudUserProfile | null>(() => {
    if (isPlaceholderConfig || !auth?.currentUser) return null;
    return loadCachedCloudProfile(auth.currentUser.uid);
  });
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showAdminMonitor, setShowAdminMonitor] = useState<boolean>(false);
  const [showFirebaseGuide, setShowFirebaseGuide] = useState<boolean>(false);
  const [tutorialModalOpen, setTutorialModalOpen] = useState<boolean>(false);
  const [isPortrait, setIsPortrait] = useState<boolean>(false);

  useEffect(() => {
    const checkPortrait = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    checkPortrait();
    window.addEventListener('resize', checkPortrait);
    window.addEventListener('orientationchange', checkPortrait);
    return () => {
      window.removeEventListener('resize', checkPortrait);
      window.removeEventListener('orientationchange', checkPortrait);
    };
  }, []);

  useEffect(() => {
    const onActivity = () => {
      if (!db || !cloudUser?.uid || isPlaceholderConfig) return;
      const now = Date.now();
      const lastSync = (window as unknown as { __lastIntSyncMs?: number }).__lastIntSyncMs || 0;
      if (now - lastSync > 15000) {
        (window as unknown as { __lastIntSyncMs?: number }).__lastIntSyncMs = now;
        void updateDoc(doc(db, 'users', cloudUser.uid), {
          lastInteractionMs: serverTimestamp(),
        }).catch(() => {});
      }
    };
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, [cloudUser?.uid, isPlaceholderConfig]);

  const handleCompleteTutorial = async (rewardCoins: number) => {
    if (cloudUser) {
      try {
        const updated = await completeTutorialAndGrantCoins(cloudUser, rewardCoins);
        setCloudUser(updated);
        soundEngine.play('victory');
        triggerScreenTransition('TUTORIAL COMPLETE', `+${rewardCoins.toLocaleString()} COINS GRANTED!`, '#f59e0b');
      } catch (err) {
        console.warn('Failed to save tutorial completion in cloud:', err);
        setF9BonusCoins((c) => c + rewardCoins);
        soundEngine.play('victory');
      }
    } else {
      setF9BonusCoins((c) => c + rewardCoins);
      soundEngine.play('victory');
      triggerScreenTransition('TUTORIAL COMPLETE', `+${rewardCoins.toLocaleString()} COINS GRANTED!`, '#f59e0b');
    }
  };
  const [hudCustomizerOpen, setHudCustomizerOpen] = useState<boolean>(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState<boolean>(false);
  const [leaderboardModalOpen, setLeaderboardModalOpen] = useState<boolean>(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [friendsList, setFriendsList] = useState<FriendRecord[]>([]);
  const [incomingFriendReqs, setIncomingFriendReqs] = useState<FriendRequestRecord[]>([]);
  const [outgoingFriendReqs, setOutgoingFriendReqs] = useState<FriendRequestRecord[]>([]);
  const [incomingRoomInvites, setIncomingRoomInvites] = useState<RoomInviteRecord[]>([]);
  const pendingInviteCreateTargetRef = useRef<{ uid: string; displayName: string } | null>(null);
  const pendingJoinApprovalRef = useRef<RoomInviteRecord | null>(null);
  const lastPresenceRef = useRef<{ status: string; fighter?: FighterId; roomCode: string }>({
    status: '',
    roomCode: '',
  });

  // Local test fallback account & Guest session state
  const [accountStore, setAccountStore] = useState<AccountStoreState>(() => loadAccountStore());
  const [guestSession, setGuestSession] = useState<GuestSession | null>(() => loadGuestSession());
  const [f9BonusCoins, setF9BonusCoins] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('koopal_f9_bonus_coins_v1') || '0');
      return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
    } catch {
      return 0;
    }
  });
  const [f9UnlockedSkins, setF9UnlockedSkins] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('koopal_f9_bonus_skins_v1');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === 'string' && s.includes(':'))
        : [];
    } catch {
      return [];
    }
  });
  const [f9UnlockedEmotes, setF9UnlockedEmotes] = useState<EmoteId[]>(() => {
    try {
      const raw = localStorage.getItem('koopal_f9_bonus_emotes_v1');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? sanitizeUnlockedEmotes(parsed as string[]) : [];
    } catch {
      return [];
    }
  });
  const [domainCutIn, setDomainCutIn] = useState<DomainCutInBanner | null>(null);
  const [lastCoinReward, setLastCoinReward] = useState<CoinRewardBreakdown | null>(null);
  const activeAccount = getActiveAccount(accountStore);
  const activeHudLayout: CustomHudLayout | undefined =
    cloudUser?.hudLayout ?? activeAccount?.hudLayout ?? guestSession?.hudLayout;
  const activeCoins =
    (cloudUser?.coins ?? activeAccount?.coins ?? guestSession?.coins ?? 0) + f9BonusCoins;
  const baseUnlockedSkins =
    cloudUser?.unlockedSkins ?? activeAccount?.unlockedSkins ?? guestSession?.unlockedSkins ?? [];
  const unlockedSkins =
    f9UnlockedSkins.length > 0
      ? Array.from(new Set([...baseUnlockedSkins, ...f9UnlockedSkins]))
      : baseUnlockedSkins;
  const baseUnlockedEmotes =
    cloudUser?.unlockedEmotes ??
    activeAccount?.unlockedEmotes ??
    guestSession?.unlockedEmotes ??
    STARTER_EMOTE_IDS;
  const unlockedEmotes = sanitizeUnlockedEmotes(
    f9UnlockedEmotes.length > 0
      ? [...baseUnlockedEmotes, ...f9UnlockedEmotes]
      : baseUnlockedEmotes
  );
  const equippedEmotes = sanitizeEquippedEmotes(
    cloudUser?.equippedEmotes ?? activeAccount?.equippedEmotes ?? guestSession?.equippedEmotes,
    unlockedEmotes
  );
  const myRoomFighterId: FighterId =
    room?.players.find((p) => p.playerId === playerId)?.fighterId ?? 'jm';
  const isAdmin = Boolean(cloudUser && isAdminEmail(cloudUser.email));
  const isLocalMatch = Boolean(room && (room.isSoloPractice || room.isTrainingMode));
  const inActiveLocalMatch = Boolean(isLocalMatch && room && room.phase !== 'lobby' && room.phase !== 'victory');
  const rewardedMatchKeyRef = useRef<string | null>(null);
  const prevViewStateRef = useRef<string>('title');

  const wsRef = useRef<WebSocket | null>(null);
  const localSessionRef = useRef<LocalRoomSession | null>(null);
  const cameraYawRef = useRef<number>(Math.PI);
  const aimPitchRef = useRef<number>(-0.45);
  const targetIdRef = useRef<string | null>(null);
  targetIdRef.current = targetId;
  const selectedSkinRef = useRef<SkinId>('classic');
  selectedSkinRef.current = selectedSkin;
  const lobbyFighterIdRef = useRef<FighterId>('jm');
  lobbyFighterIdRef.current = lobbyFighterId;

  // Latency compensation clock-sync & local prediction refs
  const clockOffsetMsRef = useRef<number>(0);
  const jitterMsRef = useRef<number>(15);
  const minRttMsRef = useRef<number>(0);
  const roomPhaseRef = useRef<RoomState['phase'] | null>(null);
  roomPhaseRef.current = room?.phase ?? null;
  const inputSeqRef = useRef<number>(0);
  const localControlRef = useRef<LocalControlState>({
    moveX: 0,
    moveZ: 0,
    blockHeld: false,
    jumpTriggerSeq: 0,
  });
  const aimPreviewRef = useRef<AimPreviewState>({
    active: false,
    cancelled: false,
    aimKind: 'none',
    originX: 0,
    originZ: 0,
    aimX: 0,
    aimZ: 0,
    radius: 3,
    range: 8,
    colorHex: 0x38bdf8,
  });
  const cursorWorldRef = useRef<{ x: number; z: number; active: boolean }>({
    x: 0,
    z: 0,
    active: false,
  });

  const tsbShiftLockRef = useRef<boolean>(false);
  tsbShiftLockRef.current = tsbShiftLock;
  const tsbFrontDashStyleRef = useRef<TsbFrontDashStyle>(tsbFrontDashStyle);
  tsbFrontDashStyleRef.current = tsbFrontDashStyle;
  const tsbJumpHeldRef = useRef<boolean>(false);
  const tsbOrbitRef = useRef<{ deltaYaw: number; deltaPitch: number }>({ deltaYaw: 0, deltaPitch: 0 });

  const urlParams = new URLSearchParams(window.location.search);
  const initialRoomCode = (urlParams.get('room') || '').toUpperCase().slice(0, 4);
  const autostartParam = urlParams.get('autostart');
  const autostartRequested = autostartParam === '1';
  const autostartTsb = autostartParam === 'tsb' || (autostartRequested && urlParams.get('mode') === 'tsb');
  const rawAutostartMap = urlParams.get('map');
  const autostartMapParam: MapId | null =
    rawAutostartMap === 'shibuya' ||
    rawAutostartMap === 'meadow' ||
    rawAutostartMap === 'temple' ||
    rawAutostartMap === 'obsidian' ||
    rawAutostartMap === 'grassfield' ||
    rawAutostartMap === 'maze'
      ? rawAutostartMap
      : null;
  const rawAutostartFighter = urlParams.get('fighter');
  const autostartFighterParam: FighterId | null =
    rawAutostartFighter === 'prime' ||
    rawAutostartFighter === 'jm' ||
    rawAutostartFighter === 'khen' ||
    rawAutostartFighter === 'marjohn' ||
    rawAutostartFighter === 'damen'
      ? rawAutostartFighter
      : null;
  const savedName = localStorage.getItem('sc3d_name') || 'Player';
  const [authHydrating, setAuthHydrating] = useState<boolean>(
    () => !isPlaceholderConfig && Boolean(auth) && !autostartRequested && !autostartTsb
  );
  const autostartPhaseRef = useRef<'idle' | 'created' | 'done'>('idle');

  const triggerScreenTransition = useCallback(
    (label: string, sublabel?: string, accentHex = '#f59e0b') => {
      setScreenTrans((prev) => ({
        key: prev.key + 1,
        label,
        sublabel,
        accentHex,
      }));
    },
    []
  );

  const sendMsg = useCallback((msg: ClientMessage, isCritical = true) => {
    if (localSessionRef.current) {
      localSessionRef.current.send(msg);
      return;
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (!canSendWsPayload(ws.bufferedAmount, isCritical)) {
        return;
      }
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const handleServerMessage = useCallback(
    (msg: ServerMessage) => {
      if (msg.type === 'net:pong') {
        const sample = updateRttJitterSample({
          clientSentAt: msg.clientSendTime,
          nowClient: Date.now(),
          serverTime: msg.serverTime,
          prevRttMs: pingMsRef.current ?? 0,
          prevJitterMs: jitterMsRef.current,
          prevMinRttMs: minRttMsRef.current,
          prevClockOffsetMs: clockOffsetMsRef.current,
        });
        minRttMsRef.current = sample.minRttMs;
        jitterMsRef.current = sample.jitterMs;
        clockOffsetMsRef.current = sample.clockOffsetMs;
        pingMsRef.current = sample.rttMs;
        notifyPerfListeners();

        const phase = roomPhaseRef.current;
        if (!phase || phase === 'lobby' || phase === 'victory') {
          setPingMs(sample.rttMs);
        }
        return;
      }

      if (msg.type === 'tsb:presence') {
        setTsbOnlineCount(msg.onlineCount);
        return;
      }

      if (msg.type === 'tsb:coinReward') {
        setF9BonusCoins((c) => c + msg.coins);
        soundEngine.play('uiSelect');
        return;
      }

      if (msg.type === 'room:joined') {
        lastObstaclesRef.current = [];
        setPlayerId(msg.playerId);
        setRoom(msg.room);
        setChatMessages(msg.chatHistory ?? []);
        setUnreadChatCount(0);
        setErrorMessage(null);
        const isLocalRoom = Boolean(msg.room.isSoloPractice || msg.room.isTrainingMode);
        if (!isLocalRoom && msg.room.gameMode !== 'tsb_battlegrounds') {
          sessionStorage.setItem('sc3d_room', msg.room.roomCode);
          sessionStorage.setItem('sc3d_token', msg.reconnectToken);
        }
        if (msg.room.gameMode === 'tsb_battlegrounds') {
          sendMsg({
            type: 'tsb:setFrontDashStyle',
            style: tsbFrontDashStyleRef.current,
          });
        } else {
          sendMsg({
            type: 'room:selectFighter',
            fighterId: lobbyFighterIdRef.current,
          });
          sendMsg({
            type: 'room:selectSkin',
            skinId: selectedSkinRef.current,
          });
        }
      } else if (msg.type === 'room:state') {
        setRoom(msg.room);
        if (msg.room.phase === 'victory') {
          soundEngine.play('victory');
        }
        if (msg.room.phase === 'lobby' || msg.room.phase === 'roundEnd' || msg.room.phase === 'countdown') {
          setDomainCutIn(null);
          if (msg.room.phase === 'lobby' || msg.room.phase === 'roundEnd') {
            lastObstaclesRef.current = [];
          }
          if (msg.room.phase === 'lobby') {
            liveSnapshotRef.current = null;
            lastHudSnapMsRef.current = 0;
            lastCriticalSigRef.current = '';
            setSnapshot(null);
            setTargetId(null);
          }
          setDamagePopups([]);
          setHitFlash(null);
        }
      } else if (msg.type === 'room:chat') {
        setChatMessages((prev) => [...prev.slice(-59), msg.message]);
        if (!chatOpenRef.current) {
          setUnreadChatCount((c) => c + 1);
        }
        if (msg.message.senderId !== playerIdRef.current) {
          soundEngine.play('chatPop');
        }
      } else if (msg.type === 'room:exited') {
        sessionStorage.removeItem('sc3d_room');
        sessionStorage.removeItem('sc3d_token');
        if (localSessionRef.current) {
          localSessionRef.current.dispose();
          localSessionRef.current = null;
        }
        lastObstaclesRef.current = [];
        setRoom(null);
        setDomainCutIn(null);
        liveSnapshotRef.current = null;
        lastHudSnapMsRef.current = 0;
        lastCriticalSigRef.current = '';
        setSnapshot(null);
        setChatMessages([]);
        setChatOpen(false);
        setUnreadChatCount(0);
        setTargetId(null);
        setDamagePopups([]);
        setHitFlash(null);
        setPendingEvents([]);
        setErrorMessage(msg.reason || 'Returned to Lobby.');
      } else if (msg.type === 'room:error') {
        soundEngine.play('lockedError');
        setErrorMessage(msg.message);
        if (msg.message.includes('not found')) {
          sessionStorage.removeItem('sc3d_room');
          sessionStorage.removeItem('sc3d_token');
        }
      } else if (msg.type === 'domain:castStart') {
        const cfg = DOMAIN_CONFIGS[msg.fighterId];
        const snapCaster = liveSnapshotRef.current?.actors.find((a) => a.playerId === msg.casterId);
        const cutSkin = msg.skinId ?? snapCaster?.skinId ?? 'ascended';
        const cutPal = resolveSkinVfxPalette(msg.fighterId, cutSkin);
        setDomainCutIn({
          id: `cast-${msg.casterId}-${msg.timestamp}`,
          casterName: msg.casterName,
          fighterId: msg.fighterId,
          skinId: cutSkin,
          domainName: msg.domainName || cfg.domainName,
          primaryHex: cutPal.primaryHex,
        });
        return;
      } else if (msg.type === 'game:snapshot') {
        const snap = msg.snapshot;
        if (snap.obstacles && snap.obstacles.length > 0) {
          lastObstaclesRef.current = snap.obstacles;
        } else if (lastObstaclesRef.current.length > 0) {
          snap.obstacles = lastObstaclesRef.current;
        }
        liveSnapshotRef.current = snap;
        const now = performance.now();
        const me = snap.actors.find((a) => a.playerId === playerIdRef.current);
        const critSig = `${snap.awakeningPhase}|${snap.awakeningCountdown ?? ''}|${snap.activeClash?.id ?? ''}|${snap.activeHeadlock?.id ?? ''}|${snap.awakeningCutscene?.id ?? ''}|${snap.awakeningCutscene?.resolved ?? ''}|${snap.awakeningBanner?.id ?? ''}|${snap.castingDomain?.phase ?? ''}|${snap.castingDomain?.casterId ?? ''}|${snap.activeDomain?.id ?? ''}|${snap.activeDomainClash?.id ?? ''}|${snap.gameMode}|${snap.kothZone?.controllerId ?? ''}|${snap.teamScores?.alpha ?? 0}-${snap.teamScores?.beta ?? 0}|${snap.obstacles?.length ?? 0}|${snap.tsbOnlineCount ?? 0}|${snap.tsbAiCount ?? 0}|${snap.tsbDummyMode ?? ''}|${(me?.tsbWallComboWindowTimer ?? 0) > 0}|${me?.tsbCarryingDebris ?? false}|${me?.isKO ?? false}|${me?.awakened ?? false}`;
        if (
          critSig !== lastCriticalSigRef.current ||
          shouldThrottleUpdate(now, lastHudSnapMsRef.current, 12)
        ) {
          lastHudSnapMsRef.current = now;
          lastCriticalSigRef.current = critSig;
          setSnapshot(snap);
        }
        if (msg.events.length > 0) {
          for (const ev of msg.events) {
            if (ev.kind === 'domainClashStart') {
              const dc = snap.activeDomainClash;
              const p1Actor = dc ? snap.actors.find((a) => a.playerId === dc.p1Id) : undefined;
              const p2Actor = dc ? snap.actors.find((a) => a.playerId === dc.p2Id) : undefined;
              setDomainCutIn({
                id: ev.id,
                casterName: dc?.p1Name ?? 'CHALLENGER',
                fighterId: ev.fighterId ?? dc?.p1FighterId ?? 'khen',
                skinId: p1Actor?.skinId ?? 'ascended',
                domainName: ev.callout || 'DOMAIN CLASH',
                primaryHex: ev.colorHex,
                isClash: true,
                challengerName: dc?.p2Name,
                challengerFighterId: dc?.p2FighterId,
                challengerSkinId: p2Actor?.skinId ?? 'ascended',
                challengerDomainName: dc ? DOMAIN_CONFIGS[dc.p2FighterId].domainName : undefined,
              });
            }
          }
          setPendingEvents((prev) => [...prev, ...msg.events]);
        }
      }
    },
    [sendMsg, notifyPerfListeners]
  );

  const handleServerMessageRef = useRef(handleServerMessage);
  handleServerMessageRef.current = handleServerMessage;

  const startLocalRoomSession = useCallback(() => {
    if (localSessionRef.current) {
      localSessionRef.current.dispose();
      localSessionRef.current = null;
    }
    const session = new LocalRoomSession({
      onMessage: (msg) => handleServerMessageRef.current(msg),
    });
    localSessionRef.current = session;
    return session;
  }, []);

  // Permanent Firebase Auth persistence & listener (never kicks user out on transient errors or reload)
  useEffect(() => {
    const firebaseAuth = auth;
    if (!firebaseAuth || isPlaceholderConfig) {
      setAuthHydrating(false);
      return;
    }
    let cancelled = false;
    let unsubAuth: () => void = () => {};
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setAuthHydrating(false);
    }, 3000);

    const initAuth = async () => {
      try {
        await persistenceReadyPromise;
        const authWithReady = firebaseAuth as typeof firebaseAuth & {
          authStateReady?: () => Promise<void>;
        };
        if (typeof authWithReady.authStateReady === 'function') {
          await authWithReady.authStateReady();
        }
      } catch {
        // continue with onAuthStateChanged even if authStateReady isn't available
      }
      if (cancelled) return;

      unsubAuth = onAuthStateChanged(firebaseAuth, async (user) => {
        if (cancelled) return;
        try {
          if (!user) {
            if (!firebaseAuth.currentUser) {
              setCloudUser(null);
              saveCachedCloudProfile(null);
            }
            return;
          }

          // Hydrate cached cloud profile immediately so session is instant & never dropped
          const cached = loadCachedCloudProfile(user.uid);
          if (cached) {
            setCloudUser(cached);
            if (cached.favoriteFighter) {
              setLobbyFighterId(cached.favoriteFighter);
            }
            setGuestSession(null);
            saveGuestSession(null);
            localStorage.setItem('sc3d_name', cached.displayName.slice(0, 20));
            window.clearTimeout(safetyTimer);
            setAuthHydrating(false);
          }

          const guestLayout = loadGuestSession()?.hudLayout;
          try {
            const profile = await upsertCloudUserOnLogin(user);
            if (cancelled) return;
            setAuthError(null);
            setCloudUser(profile);
            saveCachedCloudProfile(profile);
            if (guestLayout?.customized && !profile.hudLayout?.customized) {
              void saveHudLayoutInCloud(profile, guestLayout)
                .then((updated) => {
                  saveCachedCloudProfile(updated);
                  setCloudUser(updated);
                })
                .catch(() => {});
            }
            if (profile.favoriteFighter) {
              setLobbyFighterId(profile.favoriteFighter);
            }
            setGuestSession(null);
            saveGuestSession(null);
            localStorage.setItem('sc3d_name', profile.displayName.slice(0, 20));
          } catch (syncErr) {
            if (cancelled) return;
            const fallback = buildFallbackCloudProfile(user);
            setCloudUser((prev) => (prev?.uid === user.uid ? prev : fallback));
            saveCachedCloudProfile(fallback);
            setGuestSession(null);
            saveGuestSession(null);
            localStorage.setItem('sc3d_name', fallback.displayName.slice(0, 20));
            console.warn('Firestore profile sync delayed, using cached cloud session:', syncErr);
          }
        } catch (err) {
          setAuthError(formatReadableAuthError(err, 'Unable to sync profile with Firestore.'));
        } finally {
          window.clearTimeout(safetyTimer);
          if (!cancelled) setAuthHydrating(false);
        }
      });
    };

    void initAuth();
    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      unsubAuth();
    };
  }, [isPlaceholderConfig]);

  // Firestore user subscription: completely paused during active Solo/Training matches
  useEffect(() => {
    if (!cloudUser?.uid || isPlaceholderConfig || inActiveLocalMatch) return;
    const unsub = subscribeOwnCloudUser(cloudUser.uid, (nextProfile) => {
      saveCachedCloudProfile(nextProfile);
      setCloudUser(nextProfile);
    });
    return () => unsub();
  }, [cloudUser?.uid, isPlaceholderConfig, inActiveLocalMatch]);

  // Sync live online / in-match status + active room code to Firestore & Leaderboard
  useEffect(() => {
    if (!cloudUser || inActiveLocalMatch) return;
    const inMatch = Boolean(room && room.phase !== 'lobby' && room.phase !== 'victory');
    const nextStatus = inMatch ? 'in-match' : 'online';
    const myRoomPlayer = room?.players.find((p) => p.playerId === playerId);
    const nextFighter = myRoomPlayer?.fighterId ?? cloudUser.favoriteFighter;
    const nextRoomCode =
      room && !room.isSoloPractice && !room.isTrainingMode ? room.roomCode : '';
    const prev = lastPresenceRef.current;
    if (
      prev.status !== nextStatus ||
      prev.fighter !== nextFighter ||
      prev.roomCode !== nextRoomCode
    ) {
      lastPresenceRef.current = {
        status: nextStatus,
        fighter: nextFighter,
        roomCode: nextRoomCode,
      };
      void syncCloudPresence(
        cloudUser.uid,
        nextStatus,
        myRoomPlayer?.fighterId,
        cloudUser,
        nextRoomCode
      ).catch(() => {});
    }
  }, [
    cloudUser,
    room?.roomCode,
    room?.phase,
    room?.isSoloPractice,
    room?.isTrainingMode,
    room?.players,
    playerId,
    inActiveLocalMatch,
  ]);

  // Mark offline cleanly on page unload if signed in
  useEffect(() => {
    const uid = cloudUser?.uid;
    if (!uid) return;
    const onUnload = () => {
      void syncCloudPresence(uid, 'offline', undefined, cloudUser, '').catch(() => {});
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [cloudUser]);

  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const sendPing = (ws: WebSocket) => {
      if (localSessionRef.current || document.hidden) return;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'net:ping', clientSendTime: Date.now() } satisfies ClientMessage));
      }
    };

    const connect = () => {
      setConnectionStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnectionStatus('connected');
        setErrorMessage(null);

        sendPing(ws);
        setTimeout(() => sendPing(ws), 220);
        setTimeout(() => sendPing(ws), 500);
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => sendPing(ws), 2000);

        const savedRoom = sessionStorage.getItem('sc3d_room');
        const savedToken = sessionStorage.getItem('sc3d_token');
        const name = localStorage.getItem('sc3d_name') || 'Player';
        if (savedRoom && savedToken && !localSessionRef.current) {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              roomCode: savedRoom,
              playerName: name,
              reconnectToken: savedToken,
            } satisfies ClientMessage)
          );
        }
      };

      ws.onmessage = (ev) => {
        if (localSessionRef.current) return;
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          handleServerMessageRef.current(msg);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        setConnectionStatus('disconnected');
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByUnmount) {
          reconnectTimer = setTimeout(connect, 1500);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      wsRef.current?.close();
      localSessionRef.current?.dispose();
      localSessionRef.current = null;
    };
  }, []);

  // Expose live game-phase state attribute & trigger polished transition curtains
  useEffect(() => {
    const state =
      viewMode === 'cinema'
        ? 'cinema'
        : !room
        ? 'title'
        : room.phase === 'lobby'
        ? 'lobby'
        : room.phase === 'mapVote'
        ? 'mapVote'
        : room.phase === 'victory'
        ? 'gameover'
        : 'playing';
    document.body.dataset.state = state;

    const prev = prevViewStateRef.current;
    if (prev !== state) {
      prevViewStateRef.current = state;
      if (state === 'lobby') {
        soundEngine.play('transitionWhoosh');
        triggerScreenTransition('CHALLENGER SELECT', 'SQUAD ROOM READY', '#0ea5e9');
      } else if (state === 'mapVote') {
        soundEngine.play('transitionWhoosh');
        triggerScreenTransition('ARENA VOTE', '4 RANDOM STAGES · 5 SECONDS', '#38bdf8');
      } else if (state === 'playing' && (prev === 'lobby' || prev === 'mapVote' || prev === 'title')) {
        soundEngine.play('transitionWhoosh');
        triggerScreenTransition('ENTERING ARENA', 'GET READY FOR BATTLE', '#f59e0b');
      } else if (state === 'title' && prev !== 'title') {
        soundEngine.play('transitionWhoosh');
        triggerScreenTransition('MAIN LOBBY', 'KOOPAL CLASH', '#64748b');
      } else if (state === 'cinema') {
        soundEngine.play('transitionWhoosh');
        triggerScreenTransition('CINEMA CUT', '120S SHOWCASE', '#f59e0b');
      }
    }

    if (state === 'cinema') {
      soundEngine.stopBgm();
    } else if (state === 'playing') {
      soundEngine.startBgm('combat');
    } else {
      soundEngine.startBgm('lobby');
    }
  }, [room, viewMode, triggerScreenTransition]);

  // Prewarm domain-face & awakening portraits during countdown/combat so Domain activation has zero render hitch
  const portraitRosterSig =
    room && (room.phase === 'countdown' || room.phase === 'combat')
      ? room.players.map((p) => `${p.fighterId}:${p.skinId ?? 'classic'}`).join(',')
      : '';
  useEffect(() => {
    if (!portraitRosterSig) return;
    const entries = portraitRosterSig.split(',').flatMap((token) => {
      const [fighterId, skinId] = token.split(':') as [FighterId, SkinId];
      return [
        { fighterId, skinId: skinId || 'classic', variant: 'domain-face' as const },
        { fighterId, skinId: skinId || 'classic', variant: 'color' as const },
        { fighterId, skinId: skinId || 'classic', variant: 'bw-manga' as const },
      ];
    });
    return prewarmCutscenePortraits(entries);
  }, [portraitRosterSig]);

  // Unlock Web Audio cleanly on the very first user tap/click/keypress so lobby music plays automatically
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Persist F9 bonus coins, skin & emote unlocks cleanly across reloads
  useEffect(() => {
    try {
      localStorage.setItem('koopal_f9_bonus_coins_v1', String(f9BonusCoins));
    } catch {
      // ignore storage errors
    }
  }, [f9BonusCoins]);

  useEffect(() => {
    try {
      localStorage.setItem('koopal_f9_bonus_skins_v1', JSON.stringify(f9UnlockedSkins));
    } catch {
      // ignore storage errors
    }
  }, [f9UnlockedSkins]);

  useEffect(() => {
    try {
      localStorage.setItem('koopal_f9_bonus_emotes_v1', JSON.stringify(f9UnlockedEmotes));
    } catch {
      // ignore storage errors
    }
  }, [f9UnlockedEmotes]);

  // F9 Command Console toggle (anywhere) + Backquote Awakening Debug toggle (combat)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'F9') {
        e.preventDefault();
        setCommandOpen((v) => !v);
        return;
      }
      if (e.code === 'Escape' && commandOpen) {
        e.preventDefault();
        setCommandOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'Backquote') {
        e.preventDefault();
        setDebugOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen]);

  // Cutscene Master Clock (audio.currentTime -> CutsceneDirector -> game:cutsceneSync) + Music Fade Lifecycle
  useEffect(() => {
    const inCombat = room?.phase === 'combat';
    const cs = inCombat ? snapshot?.awakeningCutscene ?? null : null;
    const isCutscene = Boolean(inCombat && snapshot?.awakeningPhase === 'CUTSCENE' && cs);

    if (!inCombat) {
      if (cutsceneMusicActiveRef.current) {
        cutsceneMusicActiveRef.current = false;
        janeCutsceneAudio.rampFadeOut(0.45);
      }
      cutsceneIdRef.current = null;
      cutsceneDirectorRef.current = null;
      cutsceneFallbackStartRef.current = null;
      soundEngine.setDucking(false);
      if (orbIndicators.length > 0) {
        setOrbIndicators([]);
      }
      return;
    }

    if (snapshot?.awakeningPhase !== 'ORBS_ACTIVE' && orbIndicators.length > 0) {
      setOrbIndicators([]);
    }

    if (isCutscene && cs) {
      soundEngine.setDucking(true);
      if (cutsceneIdRef.current !== cs.id) {
        cutsceneIdRef.current = cs.id;
        cutsceneFallbackStartRef.current = performance.now();
        cutsceneMusicActiveRef.current = true;
        cutsceneDirectorRef.current = new CutsceneDirector([
          {
            id: 'panel_1',
            time: AWAKENING_CONFIG.TIMELINE.PANEL_1_AT,
            action: () => soundEngine.play('heavy'),
          },
          {
            id: 'panel_2',
            time: AWAKENING_CONFIG.TIMELINE.PANEL_2_AT,
            action: () => soundEngine.play('heavy'),
          },
          {
            id: 'clash_start',
            time: AWAKENING_CONFIG.TIMELINE.CLASH_START_AT,
            action: () => soundEngine.play('clashBoom'),
          },
          {
            id: 'music_fade',
            time: AWAKENING_CONFIG.TIMELINE.MUSIC_FADE_START,
            action: () => {
              janeCutsceneAudio.rampFadeOut(
                Math.max(
                  0.5,
                  AWAKENING_CONFIG.TIMELINE.MUSIC_FADE_END - AWAKENING_CONFIG.TIMELINE.MUSIC_FADE_START
                )
              );
              cutsceneMusicActiveRef.current = false;
            },
          },
        ]);
        void janeCutsceneAudio.start();
      }
    } else {
      soundEngine.setDucking(false);
      // If cutscene was interrupted or skipped, fade music immediately
      if (
        cutsceneIdRef.current &&
        pendingEvents.some(
          (ev) => ev.kind === 'awakeningClashEnd' && ev.callout === 'CLASH INTERRUPTED'
        )
      ) {
        cutsceneIdRef.current = null;
        cutsceneMusicActiveRef.current = false;
        janeCutsceneAudio.rampFadeOut(0.45);
      }
    }
  }, [room?.phase, snapshot?.awakeningPhase, snapshot?.awakeningCutscene, pendingEvents, orbIndicators.length]);

  useEffect(() => {
    const interval = setInterval(() => {
      const director = cutsceneDirectorRef.current;
      if (!director && !cutsceneMusicActiveRef.current) return;

      const audioTime = janeCutsceneAudio.getCurrentTime();
      const clock =
        audioTime !== null
          ? audioTime
          : cutsceneFallbackStartRef.current !== null
          ? (performance.now() - cutsceneFallbackStartRef.current) / 1000
          : 0;

      if (director) {
        director.update(clock);
      }

      if (room?.phase === 'combat' && snapshot?.awakeningPhase === 'CUTSCENE' && snapshot.awakeningCutscene) {
        sendMsg({
          type: 'game:cutsceneSync',
          clockSec: Number(clock.toFixed(3)),
        });
      }

      if (clock >= AWAKENING_CONFIG.TIMELINE.MUSIC_FADE_END + 0.6 && cutsceneMusicActiveRef.current) {
        cutsceneMusicActiveRef.current = false;
        janeCutsceneAudio.stop();
        cutsceneDirectorRef.current = null;
      }
    }, 65);
    return () => clearInterval(interval);
  }, [room?.phase, snapshot?.awakeningPhase, snapshot?.awakeningCutscene, sendMsg]);

  // Award persistent match Coins & sync matchHistory cleanly once when a match ends in victory
  useEffect(() => {
    if (!room) {
      rewardedMatchKeyRef.current = null;
      setLastCoinReward(null);
      return;
    }
    if (room.phase !== 'victory') {
      rewardedMatchKeyRef.current = null;
      setLastCoinReward(null);
      return;
    }
    const matchKey = `${room.roomCode}:${room.roundNumber}:${room.winnerId ?? 'draw'}:${snapshot?.serverTime ?? 0}`;
    if (rewardedMatchKeyRef.current) return;
    rewardedMatchKeyRef.current = matchKey;

    const myActor = snapshot?.actors.find((a) => a.playerId === playerId);
    const won = room.winnerId === playerId;
    const reward = calculateMatchCoinReward({
      won,
      kills: myActor?.kills ?? 0,
      damageDealt: myActor?.damageDealt ?? 0,
      isTrainingMode: room.isTrainingMode,
    });
    setLastCoinReward(reward);

    if (cloudUser && myActor && !room.isTrainingMode) {
      void commitMatchResultToCloud(cloudUser, {
        matchId: `${room.roomCode}-${Date.now()}`,
        mapId: room.mapId,
        fighterId: myActor.fighterId,
        won,
        kills: myActor.kills,
        damageDealt: Math.round(myActor.damageDealt),
        coinsEarned: reward.total,
        mode: room.isSoloPractice ? 'vs-bot' : 'arena',
        timestampMs: Date.now(),
      })
        .then((nextProfile) => setCloudUser(nextProfile))
        .catch(() => {});
    } else if (reward.total > 0 && activeAccount?.username) {
      setAccountStore((prev) => {
        const res = recordMatchReward(
          prev,
          activeAccount.username,
          reward,
          won,
          myActor?.kills ?? 0
        );
        return res.store;
      });
    } else if (reward.total > 0 && guestSession && !room.isTrainingMode) {
      setGuestSession((prev) =>
        prev ? recordGuestMatchReward(prev, reward, won, myActor?.kills ?? 0) : prev
      );
    }
  }, [room, snapshot, playerId, cloudUser, activeAccount?.username, guestSession]);

  // Optional ?autostart=1 or ?autostart=tsb quick-entry
  useEffect(() => {
    if (!autostartRequested && !autostartTsb) return;
    if (!cloudUser && !activeAccount && !guestSession) {
      const guest = createGuestSession('GuestFighter');
      setGuestSession(guest);
      localStorage.setItem('sc3d_name', guest.displayName);
      return;
    }
    const gate = canEnterArena({
      isPlaceholderConfig,
      hasCloudUser: Boolean(cloudUser),
      nameLocked: cloudUser ? Boolean(cloudUser.nameLocked) : undefined,
      hasLocalAccount: Boolean(activeAccount),
      isGuest: Boolean(guestSession),
      isBanned: Boolean(cloudUser?.banned),
      connectionStatus: 'connected',
    });
    if (!gate.allowed) return;
    if (autostartTsb) {
      if (!room && autostartPhaseRef.current === 'idle') {
        autostartPhaseRef.current = 'done';
        const fid = autostartFighterParam ?? lobbyFighterIdRef.current;
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          sendMsg({
            type: 'room:joinTsb',
            playerName: savedName,
            fighterId: fid,
            skinId: selectedSkinRef.current,
          });
        } else {
          const session = startLocalRoomSession();
          session.send({
            type: 'room:joinTsb',
            playerName: savedName,
            fighterId: fid,
            skinId: selectedSkinRef.current,
          });
        }
      }
      return;
    }
    if (!room && autostartPhaseRef.current === 'idle') {
      autostartPhaseRef.current = 'created';
      const session = startLocalRoomSession();
      session.send({
        type: 'room:create',
        playerName: savedName,
        isSoloPractice: true,
        isTrainingMode: false,
      });
    } else if (room && room.phase === 'lobby' && autostartPhaseRef.current === 'created') {
      autostartPhaseRef.current = 'done';
      if (autostartFighterParam) {
        sendMsg({ type: 'room:selectFighter', fighterId: autostartFighterParam });
      }
      if (autostartMapParam) {
        sendMsg({ type: 'room:selectMap', mapId: autostartMapParam });
      }
      sendMsg({ type: 'room:setReady', ready: true });
      sendMsg({ type: 'room:startNow' });
    }
  }, [
    autostartRequested,
    autostartTsb,
    autostartMapParam,
    autostartFighterParam,
    room,
    savedName,
    sendMsg,
    startLocalRoomSession,
    isPlaceholderConfig,
    cloudUser,
    activeAccount,
    guestSession,
  ]);

  const handleGoogleSignIn = useCallback(async () => {
    if (isPlaceholderConfig) {
      setShowFirebaseGuide(true);
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      const guestLayout = loadGuestSession()?.hudLayout;
      const profile = await signInWithGoogleCloud();
      setCloudUser(profile);
      if (guestLayout?.customized && !profile.hudLayout?.customized) {
        void saveHudLayoutInCloud(profile, guestLayout)
          .then((updated) => setCloudUser(updated))
          .catch(() => {});
      }
      if (profile.favoriteFighter) {
        setLobbyFighterId(profile.favoriteFighter);
      }
      setGuestSession(null);
      saveGuestSession(null);
      localStorage.setItem('sc3d_name', profile.displayName.slice(0, 20));
      soundEngine.play('loginSuccess');
    } catch (err) {
      soundEngine.play('lockedError');
      const code = (err as { code?: string } | null)?.code;
      const raw = formatReadableAuthError(err, 'Google sign-in failed.');
      if (code === 'auth/popup-blocked') {
        setAuthError('Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in was cancelled before completing.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(`This domain (${window.location.hostname}) is not authorized in Firebase Auth settings.`);
      } else {
        setAuthError(raw);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [isPlaceholderConfig]);

  const handlePlayAsGuest = useCallback(() => {
    setAuthError(null);
    let guest = createGuestSession('Guest');
    if (f9BonusCoins > 0) {
      guest = addGuestCoins(guest, f9BonusCoins);
      setF9BonusCoins(0);
    }
    setGuestSession(guest);
    localStorage.setItem('sc3d_name', guest.displayName);
  }, [f9BonusCoins]);

  const handleGrantF9Coins = useCallback(
    (amount = 1000) => {
      const delta = Math.max(1, Math.round(amount));
      if (activeAccount) {
        setAccountStore((prev) => addAccountCoins(prev, activeAccount.username, delta).store);
        return;
      }
      if (guestSession) {
        setGuestSession((prev) => (prev ? addGuestCoins(prev, delta) : prev));
        return;
      }
      if (cloudUser) {
        if (isAdmin) {
          const nextCoins = cloudUser.coins + delta;
          setCloudUser((prev) => (prev ? { ...prev, coins: nextCoins } : prev));
          void adminUpdateUserCoins(cloudUser.uid, nextCoins).catch(() => {
            setF9BonusCoins((c) => c + delta);
          });
          return;
        }
        setF9BonusCoins((c) => c + delta);
        return;
      }
      setF9BonusCoins((c) => c + delta);
    },
    [activeAccount, guestSession, cloudUser, isAdmin]
  );

  const handleExitGuestToLogin = useCallback(() => {
    setGuestSession(null);
    saveGuestSession(null);
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    setAuthError(null);
    await signOutCloudUser(cloudUser?.uid);
    setCloudUser(null);
    setShowAdminMonitor(false);
  }, [cloudUser?.uid]);

  const handleCreateRoom = (
    name: string,
    opts?: { isSoloPractice?: boolean; isTrainingMode?: boolean; gameMode?: GameModeId }
  ) => {
    const isLocalMode = Boolean(opts?.isSoloPractice || opts?.isTrainingMode);
    const chosenMode: GameModeId = opts?.isTrainingMode ? 'classic' : opts?.gameMode ?? selectedMode;
    const gate = canEnterArena({
      isPlaceholderConfig,
      hasCloudUser: Boolean(cloudUser),
      nameLocked: cloudUser ? Boolean(cloudUser.nameLocked) : undefined,
      hasLocalAccount: Boolean(activeAccount),
      isGuest: Boolean(guestSession),
      isBanned: Boolean(cloudUser?.banned),
      connectionStatus: isLocalMode ? 'connected' : connectionStatus,
    });
    if (!gate.allowed) {
      soundEngine.play('lockedError');
      setErrorMessage(gate.reason || 'Sign in with Google or play as Guest required.');
      return;
    }
    setErrorMessage(null);
    localStorage.setItem('sc3d_name', name);
    if (isLocalMode) {
      const session = startLocalRoomSession();
      session.send({
        type: 'room:create',
        playerName: name,
        isSoloPractice: Boolean(opts?.isSoloPractice),
        isTrainingMode: Boolean(opts?.isTrainingMode),
        gameMode: chosenMode,
      });
      return;
    }
    if (localSessionRef.current) {
      localSessionRef.current.dispose();
      localSessionRef.current = null;
    }
    sendMsg({
      type: 'room:create',
      playerName: name,
      isSoloPractice: false,
      isTrainingMode: false,
      gameMode: chosenMode,
    });
  };

  const handleJoinRoom = useCallback(
    (code: string, name: string) => {
      const gate = canEnterArena({
        isPlaceholderConfig,
        hasCloudUser: Boolean(cloudUser),
        nameLocked: cloudUser ? Boolean(cloudUser.nameLocked) : undefined,
        hasLocalAccount: Boolean(activeAccount),
        isGuest: Boolean(guestSession),
        isBanned: Boolean(cloudUser?.banned),
        connectionStatus,
      });
      if (!gate.allowed) {
        soundEngine.play('lockedError');
        setErrorMessage(gate.reason || 'Sign in with Google or play as Guest required.');
        return;
      }
      if (localSessionRef.current) {
        localSessionRef.current.dispose();
        localSessionRef.current = null;
      }
      setErrorMessage(null);
      localStorage.setItem('sc3d_name', name);
      sendMsg({ type: 'room:join', roomCode: code, playerName: name });
    },
    [isPlaceholderConfig, cloudUser, activeAccount, guestSession, connectionStatus, sendMsg]
  );

  const handleJoinTsb = useCallback(
    (name: string) => {
      const gate = canEnterArena({
        isPlaceholderConfig,
        hasCloudUser: Boolean(cloudUser),
        nameLocked: cloudUser ? Boolean(cloudUser.nameLocked) : undefined,
        hasLocalAccount: Boolean(activeAccount),
        isGuest: Boolean(guestSession),
        isBanned: Boolean(cloudUser?.banned),
        connectionStatus: 'connected',
      });
      if (!gate.allowed) {
        soundEngine.play('lockedError');
        setErrorMessage(gate.reason || 'Sign in with Google or play as Guest required.');
        return;
      }
      setErrorMessage(null);
      setTsbShiftLock(false);
      localStorage.setItem('sc3d_name', name);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        if (localSessionRef.current) {
          localSessionRef.current.dispose();
          localSessionRef.current = null;
        }
        sendMsg({
          type: 'room:joinTsb',
          playerName: name,
          fighterId: lobbyFighterIdRef.current,
          skinId: selectedSkinRef.current,
        });
      } else {
        const session = startLocalRoomSession();
        session.send({
          type: 'room:joinTsb',
          playerName: name,
          fighterId: lobbyFighterIdRef.current,
          skinId: selectedSkinRef.current,
        });
      }
    },
    [isPlaceholderConfig, cloudUser, activeAccount, guestSession, sendMsg, startLocalRoomSession]
  );

  const handleJoinRoomRef = useRef(handleJoinRoom);
  handleJoinRoomRef.current = handleJoinRoom;

  // Realtime Social Listeners: Leaderboard, Friends, Friend Requests, and Live Room Invites
  useEffect(() => {
    if (!cloudUser?.uid || isPlaceholderConfig || inActiveLocalMatch) return;
    const uid = cloudUser.uid;
    const displayName = cloudUser.displayName;
    const unsubLb = subscribeLeaderboard(setLeaderboardEntries);
    const unsubFr = subscribeFriends(uid, setFriendsList);
    const unsubReq = subscribeFriendRequests(uid, (inc, out) => {
      setIncomingFriendReqs(inc);
      setOutgoingFriendReqs(out);
    });
    const unsubInv = subscribeRoomInvites(uid, (inc, acceptedJoinReqs) => {
      setIncomingRoomInvites(inc);
      if (acceptedJoinReqs.length > 0) {
        const accepted = acceptedJoinReqs[0];
        void dismissAcceptedJoinRequest(accepted.inviteId);
        setFriendsModalOpen(false);
        setLeaderboardModalOpen(false);
        handleJoinRoomRef.current(accepted.roomCode, displayName);
      }
    });
    return () => {
      unsubLb();
      unsubFr();
      unsubReq();
      unsubInv();
    };
  }, [cloudUser?.uid, cloudUser?.displayName, isPlaceholderConfig, inActiveLocalMatch]);

  // Complete queued invite / join-request approval once a multiplayer roomCode is ready
  useEffect(() => {
    if (!cloudUser || !room || room.isSoloPractice || room.isTrainingMode || !room.roomCode) return;
    const pendingTarget = pendingInviteCreateTargetRef.current;
    if (pendingTarget) {
      pendingInviteCreateTargetRef.current = null;
      void sendRoomInviteOrJoinRequest({
        myProfile: cloudUser,
        target: pendingTarget,
        kind: 'invite',
        roomCode: room.roomCode,
        gameMode: room.gameMode,
      }).catch(() => {});
    }
    const pendingJoinReq = pendingJoinApprovalRef.current;
    if (pendingJoinReq) {
      pendingJoinApprovalRef.current = null;
      void respondToRoomInvite(pendingJoinReq, true, room.roomCode, room.gameMode).catch(() => {});
    }
  }, [cloudUser, room]);

  const friendUids = useMemo(() => new Set(friendsList.map((f) => f.friendUid)), [friendsList]);
  const pendingOutgoingFriendUids = useMemo(
    () => new Set(outgoingFriendReqs.map((r) => r.toUid)),
    [outgoingFriendReqs]
  );

  const handleLockPermanentName = useCallback(
    async (desiredName: string) => {
      if (!cloudUser) return;
      const updated = await claimPermanentNameInCloud(cloudUser, desiredName);
      setCloudUser(updated);
      localStorage.setItem('sc3d_name', updated.displayName.slice(0, 20));
      soundEngine.play('loginSuccess');
    },
    [cloudUser]
  );

  const handleSendFriendReq = useCallback(
    async (target: { uid: string; displayName: string }) => {
      if (!cloudUser) throw new Error('Sign in with Google to add friends.');
      await sendFriendRequest(cloudUser, target);
    },
    [cloudUser]
  );

  const handleAddFriendByName = useCallback(
    async (rawName: string): Promise<string> => {
      if (!cloudUser) throw new Error('Sign in with Google to add friends.');
      const found = await lookupPlayerByPermanentName(rawName, leaderboardEntries);
      if (!found) {
        throw new Error(
          `No player found named "${rawName.trim()}". Ask them to log in and lock their name first!`
        );
      }
      await sendFriendRequest(cloudUser, { uid: found.uid, displayName: found.displayName });
      return found.displayName;
    },
    [cloudUser, leaderboardEntries]
  );

  const handleRespondFriendReq = useCallback(
    async (req: FriendRequestRecord, accept: boolean, senderFighter?: FighterId) => {
      if (!cloudUser) return;
      await respondToFriendRequest(cloudUser, req, accept, senderFighter);
    },
    [cloudUser]
  );

  const handleRemoveFriend = useCallback(
    async (friendUid: string) => {
      if (!cloudUser) return;
      await removeFriendInCloud(cloudUser.uid, friendUid);
    },
    [cloudUser]
  );

  const handleInviteFriend = useCallback(
    async (friend: FriendRecord) => {
      if (!cloudUser) throw new Error('Sign in with Google first.');
      if (room && !room.isSoloPractice && !room.isTrainingMode) {
        await sendRoomInviteOrJoinRequest({
          myProfile: cloudUser,
          target: { uid: friend.friendUid, displayName: friend.displayName },
          kind: 'invite',
          roomCode: room.roomCode,
          gameMode: room.gameMode,
        });
        return;
      }
      // Automatically create a multiplayer squad room, then dispatch invite on room:joined
      pendingInviteCreateTargetRef.current = {
        uid: friend.friendUid,
        displayName: friend.displayName,
      };
      handleCreateRoom(cloudUser.displayName, { gameMode: selectedMode });
    },
    [cloudUser, room, selectedMode]
  );

  const handleAskToJoinFriend = useCallback(
    async (friend: FriendRecord, liveInfo?: LeaderboardEntry) => {
      if (!cloudUser) throw new Error('Sign in with Google first.');
      await sendRoomInviteOrJoinRequest({
        myProfile: cloudUser,
        target: { uid: friend.friendUid, displayName: friend.displayName },
        kind: 'join_request',
        roomCode: liveInfo?.currentRoomCode ?? '',
        gameMode: room?.gameMode ?? selectedMode,
      });
    },
    [cloudUser, room?.gameMode, selectedMode]
  );

  const handleAcceptRoomInvite = useCallback(
    async (invite: RoomInviteRecord) => {
      if (!cloudUser) return;
      if (invite.kind === 'invite') {
        await respondToRoomInvite(invite, true);
        setFriendsModalOpen(false);
        setLeaderboardModalOpen(false);
        handleJoinRoom(invite.roomCode, cloudUser.displayName);
      } else {
        if (room && !room.isSoloPractice && !room.isTrainingMode) {
          await respondToRoomInvite(invite, true, room.roomCode, room.gameMode);
        } else {
          pendingJoinApprovalRef.current = invite;
          handleCreateRoom(cloudUser.displayName, { gameMode: invite.gameMode || selectedMode });
        }
      }
    },
    [cloudUser, room, selectedMode, handleJoinRoom]
  );

  const handleDeclineRoomInvite = useCallback(async (invite: RoomInviteRecord) => {
    await respondToRoomInvite(invite, false);
  }, []);

  const handleLeave = () => {
    janeCutsceneAudio.rampFadeOut(0.35);
    soundEngine.setDucking(false);
    cutsceneIdRef.current = null;
    cutsceneDirectorRef.current = null;
    cutsceneMusicActiveRef.current = false;
    sessionStorage.removeItem('sc3d_room');
    sessionStorage.removeItem('sc3d_token');
    if (localSessionRef.current) {
      localSessionRef.current.dispose();
      localSessionRef.current = null;
    } else {
      sendMsg({ type: 'room:leave' });
    }
    lastObstaclesRef.current = [];
    liveSnapshotRef.current = null;
    lastHudSnapMsRef.current = 0;
    lastCriticalSigRef.current = '';
    setRoom(null);
    setDomainCutIn(null);
    setSnapshot(null);
    setChatMessages([]);
    setChatOpen(false);
    setUnreadChatCount(0);
    setTargetId(null);
    setDamagePopups([]);
    setHitFlash(null);
    setOrbIndicators([]);
    setTsbShiftLock(false);
    tsbJumpHeldRef.current = false;
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore pointer lock errors
    }
  };

  const handleToggleChat = useCallback(() => {
    setChatOpen((prev) => {
      const next = !prev;
      if (next) setUnreadChatCount(0);
      return next;
    });
  }, []);

  const handleSendChat = useCallback(
    (text: string) => {
      sendMsg({ type: 'room:chat', text });
    },
    [sendMsg]
  );

  const lastMoveNetSentRef = useRef<{ time: number; moveX: number; moveZ: number }>({
    time: 0,
    moveX: 0,
    moveZ: 0,
  });

  const handleMoveInput = useCallback(
    (moveX: number, moveZ: number) => {
      localControlRef.current.moveX = moveX;
      localControlRef.current.moveZ = moveZ;

      const now = performance.now();
      const prev = lastMoveNetSentRef.current;
      if (
        !shouldSendMovePacket({
          moveX,
          moveZ,
          prevMoveX: prev.moveX,
          prevMoveZ: prev.moveZ,
          elapsedSinceLastSendMs: now - prev.time,
          heartbeatMs: 110,
        })
      ) {
        return;
      }

      const isStopPacket = Math.abs(moveX) < 0.001 && Math.abs(moveZ) < 0.001;
      lastMoveNetSentRef.current = { time: now, moveX, moveZ };
      inputSeqRef.current += 1;
      sendMsg(
        {
          type: 'game:input',
          seq: inputSeqRef.current,
          moveX: quantizeNetFloat(moveX, 3),
          moveZ: quantizeNetFloat(moveZ, 3),
          aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
          aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
          targetId: targetIdRef.current,
          blockHeld: localControlRef.current.blockHeld,
          jumpHeld: tsbJumpHeldRef.current,
          shiftLock: tsbShiftLockRef.current,
        },
        isStopPacket
      );
    },
    [sendMsg]
  );

  const handleJump = useCallback(() => {
    inputSeqRef.current += 1;
    localControlRef.current.jumpTriggerSeq += 1;
    sendMsg({
      type: 'game:jump',
      seq: inputSeqRef.current,
    });
  }, [sendMsg]);

  const handleToggleFlight = useCallback(() => {
    inputSeqRef.current += 1;
    sendMsg({
      type: 'game:toggleFlight',
      seq: inputSeqRef.current,
    });
  }, [sendMsg]);

  const handleDash = useCallback(() => {
    inputSeqRef.current += 1;
    sendMsg({
      type: 'game:dash',
      seq: inputSeqRef.current,
      moveX: quantizeNetFloat(localControlRef.current.moveX, 3),
      moveZ: quantizeNetFloat(localControlRef.current.moveZ, 3),
      aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
    });
  }, [sendMsg]);

  const handleGrab = useCallback(() => {
    inputSeqRef.current += 1;
    sendMsg({
      type: 'game:grab',
      seq: inputSeqRef.current,
      aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
      targetId: targetIdRef.current,
    });
  }, [sendMsg]);

  const handleClashPick = useCallback(
    (clashId: string, choice: CombatMoveType) => {
      sendMsg({
        type: 'game:clashPick',
        clashId,
        choice,
      });
    },
    [sendMsg]
  );

  const handleToggleTsbShiftLock = useCallback(() => {
    setTsbShiftLock((prev) => {
      const next = !prev;
      tsbShiftLockRef.current = next;
      try {
        const canvasEl = document.querySelector('[data-testid="arena-canvas"] canvas') as HTMLCanvasElement | null;
        if (next && canvasEl && document.pointerLockElement !== canvasEl) {
          void canvasEl.requestPointerLock?.();
        } else if (!next && document.pointerLockElement) {
          document.exitPointerLock?.();
        }
      } catch {
        // Safe fallback inside restricted iframes / headless browsers
      }
      inputSeqRef.current += 1;
      sendMsg({
        type: 'game:input',
        seq: inputSeqRef.current,
        moveX: quantizeNetFloat(localControlRef.current.moveX, 3),
        moveZ: quantizeNetFloat(localControlRef.current.moveZ, 3),
        aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
        aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
        targetId: targetIdRef.current,
        blockHeld: localControlRef.current.blockHeld,
        jumpHeld: tsbJumpHeldRef.current,
        shiftLock: next,
      });
      return next;
    });
  }, [sendMsg]);

  const handleTsbJumpHeldChange = useCallback(
    (held: boolean) => {
      tsbJumpHeldRef.current = held;
      inputSeqRef.current += 1;
      sendMsg({
        type: 'game:input',
        seq: inputSeqRef.current,
        moveX: quantizeNetFloat(localControlRef.current.moveX, 3),
        moveZ: quantizeNetFloat(localControlRef.current.moveZ, 3),
        aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
        aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
        targetId: targetIdRef.current,
        blockHeld: localControlRef.current.blockHeld,
        jumpHeld: held,
        shiftLock: tsbShiftLockRef.current,
      });
    },
    [sendMsg]
  );

  const handleChangeTsbFrontDashStyle = useCallback(
    (style: TsbFrontDashStyle) => {
      setTsbFrontDashStyle(style);
      tsbFrontDashStyleRef.current = style;
      try {
        localStorage.setItem('koopal_tsb_front_dash', style);
      } catch {
        // ignore storage errors
      }
      sendMsg({ type: 'tsb:setFrontDashStyle', style });
    },
    [sendMsg]
  );

  const handleToggleShowTsbHitboxes = useCallback(() => {
    setShowTsbHitboxes((v) => !v);
  }, []);

  const handleTsbDash = useCallback(
    (dir: TsbDashDirection) => {
      inputSeqRef.current += 1;
      sendMsg({
        type: 'game:dash',
        seq: inputSeqRef.current,
        moveX: quantizeNetFloat(localControlRef.current.moveX, 3),
        moveZ: quantizeNetFloat(localControlRef.current.moveZ, 3),
        aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
        dashDir: dir,
        frontDashStyle: tsbFrontDashStyleRef.current,
      });
    },
    [sendMsg]
  );

  const handleTsbM1 = useCallback(
    (jumpHeld: boolean) => {
      inputSeqRef.current += 1;
      sendMsg({
        type: 'game:ability',
        seq: inputSeqRef.current,
        slot: 0,
        aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
        aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
        targetId: targetIdRef.current,
        jumpHeld,
        shiftLock: tsbShiftLockRef.current,
      });
    },
    [sendMsg]
  );

  const handleTsbThrowDebris = useCallback(() => {
    sendMsg({
      type: 'tsb:throwDebris',
      aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
      aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
    });
  }, [sendMsg]);

  const handleTsbSwitchCharacter = useCallback(
    (fighterId: FighterId) => {
      sendMsg({
        type: 'tsb:switchCharacter',
        fighterId,
        skinId: selectedSkinRef.current,
      });
    },
    [sendMsg]
  );

  const handleTsbDummyMode = useCallback(
    (mode: TsbDummyMode) => {
      sendMsg({ type: 'tsb:dummyConfig', mode });
    },
    [sendMsg]
  );

  const handleTsbAiCount = useCallback(
    (count: number) => {
      sendMsg({ type: 'tsb:setAiCount', count });
    },
    [sendMsg]
  );

  const handleBlockHoldChange = useCallback(
    (held: boolean) => {
      inputSeqRef.current += 1;
      localControlRef.current.blockHeld = held;
      sendMsg({
        type: 'game:input',
        seq: inputSeqRef.current,
        moveX: quantizeNetFloat(localControlRef.current.moveX, 3),
        moveZ: quantizeNetFloat(localControlRef.current.moveZ, 3),
        aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
        aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
        targetId: targetIdRef.current,
        blockHeld: held,
        jumpHeld: tsbJumpHeldRef.current,
        shiftLock: tsbShiftLockRef.current,
      });
    },
    [sendMsg]
  );

  const handleCastAbility = useCallback(
    (
      slot: AbilitySlot,
      holdHeavy?: boolean,
      aimPayload?: { aimX?: number; aimZ?: number; isHoldVariant?: boolean }
    ) => {
      inputSeqRef.current += 1;
      sendMsg({
        type: 'game:ability',
        seq: inputSeqRef.current,
        slot,
        holdHeavy,
        aimYaw: quantizeNetFloat(cameraYawRef.current, 3),
        aimPitch: quantizeNetFloat(aimPitchRef.current, 3),
        targetId: targetIdRef.current,
        aimX: aimPayload?.aimX !== undefined ? quantizeNetFloat(aimPayload.aimX, 2) : undefined,
        aimZ: aimPayload?.aimZ !== undefined ? quantizeNetFloat(aimPayload.aimZ, 2) : undefined,
        isHoldVariant: aimPayload?.isHoldVariant,
        jumpHeld: tsbJumpHeldRef.current,
        shiftLock: tsbShiftLockRef.current,
      });
    },
    [sendMsg]
  );

  const handleAimUpdate = useCallback(
    (aimX: number, aimZ: number) => {
      sendMsg(
        {
          type: 'game:aimUpdate',
          aimX: quantizeNetFloat(aimX, 2),
          aimZ: quantizeNetFloat(aimZ, 2),
        },
        false
      );
    },
    [sendMsg]
  );

  const handleCanvasAttack = useCallback(
    (shiftHeld: boolean) => {
      if (room?.gameMode === 'tsb_battlegrounds') {
        handleTsbM1(tsbJumpHeldRef.current);
        return;
      }
      const cw = cursorWorldRef.current;
      if (cw.active) {
        handleCastAbility(0, shiftHeld, { aimX: cw.x, aimZ: cw.z });
      } else {
        handleCastAbility(0, shiftHeld);
      }
    },
    [handleCastAbility, handleTsbM1, room?.gameMode]
  );

  const handleCancelAim = useCallback(() => {
    setCancelAimTriggerSeq((v) => v + 1);
  }, []);

  const handleToggleLockOn = useCallback(() => {
    setLockOnEnabled((v) => !v);
  }, []);

  const handleDomainActivate = useCallback(() => {
    sendMsg({ type: 'game:domainActivate' });
  }, [sendMsg]);

  const handleDomainClashMash = useCallback(() => {
    sendMsg({ type: 'game:domainClashMash' });
  }, [sendMsg]);

  const handleUseItem = useCallback(
    (aimX?: number, aimZ?: number) => {
      inputSeqRef.current += 1;
      sendMsg({
        type: 'game:useItem',
        seq: inputSeqRef.current,
        aimX: aimX !== undefined ? quantizeNetFloat(aimX, 2) : undefined,
        aimZ: aimZ !== undefined ? quantizeNetFloat(aimZ, 2) : undefined,
      });
    },
    [sendMsg]
  );

  const handleNpcDialogue = useCallback(
    (choice: 'fight' | 'bye') => {
      sendMsg({ type: 'game:npcDialogue', choice });
    },
    [sendMsg]
  );

  const handleOpenAdminMonitor = useCallback(() => {
    setShowAdminMonitor(true);
  }, []);

  const handleRematch = useCallback(() => {
    sendMsg({ type: 'room:rematch' });
  }, [sendMsg]);

  const handleTrainingConfig = useCallback(
    (cfg: Partial<TrainingConfig> & { resetDummyDps?: boolean }) => {
      sendMsg({
        type: 'game:trainingConfig',
        ...cfg,
      });
    },
    [sendMsg]
  );

  const handleAwakeningMash = useCallback(() => {
    soundEngine.play('mashTick');
    sendMsg({ type: 'game:awakeningMash' });
  }, [sendMsg]);

  const handleAwakeningSkip = useCallback(() => {
    const clashAt = AWAKENING_CONFIG.TIMELINE.CLASH_START_AT;
    janeCutsceneAudio.seekTo(clashAt);
    cutsceneFallbackStartRef.current = performance.now() - clashAt * 1000;
    soundEngine.play('clashBoom');
    sendMsg({ type: 'game:awakeningSkip' });
  }, [sendMsg]);

  const handleAwakeningDebug = useCallback(
    (action: AwakeningDebugAction) => {
      sendMsg({ type: 'game:debug', action });
    },
    [sendMsg]
  );

  const handleConsumeEvents = useCallback(() => {
    setPendingEvents([]);
  }, []);

  const handleSpawnDamagePopup = useCallback((popup: DamagePopup) => {
    setDamagePopups((prev) => [...prev.slice(-9), popup]);
    setTimeout(() => {
      setDamagePopups((prev) => prev.filter((p) => p.id !== popup.id));
    }, 560);
  }, []);

  const handleHitFlash = useCallback((flash: HitFlashInfo) => {
    setHitFlash(flash);
    setTimeout(() => {
      setHitFlash((cur) => (cur?.id === flash.id ? null : cur));
    }, 340);
  }, []);

  const handleScreenTint = useCallback((tint: ScreenTintInfo) => {
    setScreenTint(tint);
    setTimeout(() => {
      setScreenTint((cur) => (cur?.id === tint.id ? null : cur));
    }, tint.durationMs);
  }, []);

  const handleLoginAccount = useCallback((username: string) => {
    setAccountStore((prev) => {
      const res = loginOrCreateAccount(prev, username);
      if (res) {
        localStorage.setItem('sc3d_name', res.account.username);
        return res.store;
      }
      return prev;
    });
  }, []);

  const handleLogoutAccount = useCallback(() => {
    setAccountStore((prev) => logoutAccount(prev));
    setSelectedSkin('classic');
  }, []);

  // Ensure selected skin stays unlocked for the active fighter/account
  useEffect(() => {
    if (!isSkinUnlocked(unlockedSkins, myRoomFighterId, selectedSkin)) {
      setSelectedSkin('classic');
      if (room && room.phase === 'lobby') {
        sendMsg({ type: 'room:selectSkin', skinId: 'classic' });
      }
    }
  }, [unlockedSkins, myRoomFighterId, selectedSkin, room, sendMsg]);

  const handleOpenShop = useCallback(
    (fighterId?: FighterId, skinId?: SkinId, tab: 'skins' | 'emotes' = 'skins') => {
      setShopModal({ open: true, fighterId, skinId, tab });
    },
    []
  );

  const handleSaveHudLayout = useCallback(
    (nextLayout: CustomHudLayout) => {
      const clean = sanitizeHudLayout(nextLayout);
      if (cloudUser) {
        setCloudUser((prev) => (prev ? { ...prev, hudLayout: clean } : prev));
        void saveHudLayoutInCloud(cloudUser, clean)
          .then((updated) => setCloudUser(updated))
          .catch(() => {});
        return;
      }
      if (activeAccount) {
        setAccountStore((prev) => setAccountHudLayout(prev, activeAccount.username, clean).store);
        return;
      }
      if (guestSession) {
        setGuestSession((prev) => (prev ? setGuestHudLayout(prev, clean) : prev));
      }
    },
    [cloudUser, activeAccount, guestSession]
  );

  const handlePurchaseSkin = useCallback(
    async (fighterId: FighterId, skinId: SkinId): Promise<{ ok: boolean; error?: string }> => {
      const check = purchaseSkin({
        coins: activeCoins,
        unlockedSkins,
        fighterId,
        skinId,
      });
      if (!check.ok) {
        const msg =
          check.reason === 'already_unlocked'
            ? 'Skin is already unlocked.'
            : `Need ${check.cost} Coins to buy this skin.`;
        return { ok: false, error: msg };
      }

      if (cloudUser) {
        if (cloudUser.coins >= check.cost) {
          try {
            const next = await purchaseSkinInCloud(cloudUser, check.unlockKey, check.cost);
            setCloudUser(next);
          } catch (err) {
            return {
              ok: false,
              error: err instanceof Error ? err.message : 'Unable to save purchase.',
            };
          }
        } else if (f9BonusCoins >= check.cost) {
          setF9BonusCoins((c) => Math.max(0, c - check.cost));
          setF9UnlockedSkins((prev) =>
            prev.includes(check.unlockKey) ? prev : [...prev, check.unlockKey]
          );
        } else {
          const fromCloud = Math.min(cloudUser.coins, check.cost);
          const fromBonus = check.cost - fromCloud;
          setF9BonusCoins((c) => Math.max(0, c - fromBonus));
          setF9UnlockedSkins((prev) =>
            prev.includes(check.unlockKey) ? prev : [...prev, check.unlockKey]
          );
        }
      } else if (activeAccount) {
        const totalAvail = activeAccount.coins + f9BonusCoins;
        if (totalAvail < check.cost) {
          return { ok: false, error: `Need ${check.cost} Coins.` };
        }
        const res = unlockAccountSkin(
          accountStore,
          activeAccount.username,
          check.unlockKey,
          Math.min(activeAccount.coins, check.cost)
        );
        if (res.ok) {
          setAccountStore(res.store);
          const rem = check.cost - Math.min(activeAccount.coins, check.cost);
          if (rem > 0) setF9BonusCoins((c) => Math.max(0, c - rem));
        } else if (f9BonusCoins >= check.cost) {
          setF9BonusCoins((c) => Math.max(0, c - check.cost));
          setF9UnlockedSkins((prev) =>
            prev.includes(check.unlockKey) ? prev : [...prev, check.unlockKey]
          );
        } else {
          return { ok: false, error: `Need ${check.cost} Coins.` };
        }
      } else if (guestSession) {
        const totalAvail = guestSession.coins + f9BonusCoins;
        if (totalAvail < check.cost) {
          return { ok: false, error: `Need ${check.cost} Coins.` };
        }
        const fromGuest = Math.min(guestSession.coins, check.cost);
        const fromBonus = check.cost - fromGuest;
        const res = unlockGuestSkin(guestSession, check.unlockKey, fromGuest);
        if (!res.ok) {
          return { ok: false, error: `Need ${check.cost} Coins.` };
        }
        setGuestSession(res.guest);
        if (fromBonus > 0) {
          setF9BonusCoins((c) => Math.max(0, c - fromBonus));
        }
      } else {
        return { ok: false, error: 'Sign in first to purchase skins.' };
      }

      setSelectedSkin(skinId);
      if (room && room.phase === 'lobby') {
        if (fighterId !== myRoomFighterId) {
          sendMsg({ type: 'room:selectFighter', fighterId });
        }
        sendMsg({ type: 'room:selectSkin', skinId });
      }
      return { ok: true };
    },
    [
      activeCoins,
      unlockedSkins,
      cloudUser,
      f9BonusCoins,
      activeAccount,
      accountStore,
      guestSession,
      room,
      myRoomFighterId,
      sendMsg,
    ]
  );

  const handleEquipSkin = useCallback(
    (fighterId: FighterId, skinId: SkinId) => {
      if (!isSkinUnlocked(unlockedSkins, fighterId, skinId)) {
        return;
      }
      setSelectedSkin(skinId);
      if (cloudUser) {
        void equipSkinInCloud(cloudUser, fighterId, skinId)
          .then((nextProfile) => setCloudUser(nextProfile))
          .catch(() => {});
      }
      if (room && room.phase === 'lobby') {
        if (fighterId !== myRoomFighterId) {
          sendMsg({ type: 'room:selectFighter', fighterId });
        }
        sendMsg({ type: 'room:selectSkin', skinId });
      }
    },
    [unlockedSkins, cloudUser, room, myRoomFighterId, sendMsg]
  );

  const handlePurchaseEmote = useCallback(
    async (emoteId: EmoteId): Promise<{ ok: boolean; error?: string }> => {
      const check = purchaseEmote(activeCoins, unlockedEmotes, emoteId);
      if (!check.ok) {
        return { ok: false, error: check.reason };
      }
      const price = activeCoins - check.coins;
      if (cloudUser) {
        if (cloudUser.coins >= price) {
          try {
            const next = await purchaseEmoteInCloud(cloudUser, emoteId);
            setCloudUser(next);
          } catch (err) {
            return {
              ok: false,
              error: err instanceof Error ? err.message : 'Unable to save emote purchase.',
            };
          }
        } else if (f9BonusCoins >= price) {
          setF9BonusCoins((c) => Math.max(0, c - price));
          setF9UnlockedEmotes((prev) => (prev.includes(emoteId) ? prev : [...prev, emoteId]));
        } else {
          const fromCloud = Math.min(cloudUser.coins, price);
          const fromBonus = price - fromCloud;
          setF9BonusCoins((c) => Math.max(0, c - fromBonus));
          setF9UnlockedEmotes((prev) => (prev.includes(emoteId) ? prev : [...prev, emoteId]));
        }
      } else if (activeAccount) {
        const totalAvail = activeAccount.coins + f9BonusCoins;
        if (totalAvail < price) {
          return { ok: false, error: `Need ${price} Coins.` };
        }
        if (activeAccount.coins >= price) {
          const res = unlockAccountEmote(accountStore, activeAccount.username, emoteId);
          if (!res.ok) return { ok: false, error: 'Unable to unlock emote.' };
          setAccountStore(res.store);
        } else {
          setF9BonusCoins((c) => Math.max(0, c - price));
          setF9UnlockedEmotes((prev) => (prev.includes(emoteId) ? prev : [...prev, emoteId]));
        }
      } else if (guestSession) {
        const totalAvail = guestSession.coins + f9BonusCoins;
        if (totalAvail < price) {
          return { ok: false, error: `Need ${price} Coins.` };
        }
        if (guestSession.coins >= price) {
          const res = unlockGuestEmote(guestSession, emoteId);
          if (!res.ok) return { ok: false, error: 'Unable to unlock emote.' };
          setGuestSession(res.guest);
        } else {
          setF9BonusCoins((c) => Math.max(0, c - price));
          setF9UnlockedEmotes((prev) => (prev.includes(emoteId) ? prev : [...prev, emoteId]));
        }
      } else {
        return { ok: false, error: 'Sign in first to purchase emotes.' };
      }
      return { ok: true };
    },
    [activeCoins, unlockedEmotes, cloudUser, f9BonusCoins, activeAccount, accountStore, guestSession]
  );

  const handleEquipEmoteSlot = useCallback(
    (slotIndex: number, emoteId: EmoteId) => {
      const res = assignEmoteWheelSlot(equippedEmotes, unlockedEmotes, slotIndex, emoteId);
      if (!res.ok) return;
      if (cloudUser) {
        setCloudUser((prev) => (prev ? { ...prev, equippedEmotes: res.equippedEmotes } : prev));
        void equipEmotesInCloud(cloudUser, res.equippedEmotes)
          .then((nextProfile) => setCloudUser(nextProfile))
          .catch(() => {});
        return;
      }
      if (activeAccount) {
        setAccountStore((prev) =>
          setAccountEquippedEmotes(prev, activeAccount.username, res.equippedEmotes).store
        );
        return;
      }
      if (guestSession) {
        setGuestSession((prev) =>
          prev ? setGuestEquippedEmotes(prev, res.equippedEmotes) : prev
        );
      }
    },
    [equippedEmotes, unlockedEmotes, cloudUser, activeAccount, guestSession]
  );

  const handleEmote = useCallback(
    (emoteId: EmoteId | null) => {
      sendMsg({ type: 'game:emote', emoteId });
    },
    [sendMsg]
  );

  const isAuthenticatedOrGuest = Boolean(cloudUser || activeAccount || guestSession);
  const socialBadgeCount = incomingFriendReqs.length + incomingRoomInvites.length;
  const mustLockPermanentName = Boolean(
    !isPlaceholderConfig && cloudUser && !cloudUser.nameLocked && !inActiveLocalMatch
  );
  const anyModalOpen =
    shopModal.open ||
    hudCustomizerOpen ||
    showAdminMonitor ||
    showFirebaseGuide ||
    commandOpen ||
    friendsModalOpen ||
    leaderboardModalOpen ||
    mustLockPermanentName;

  return (
    <main className="fixed inset-0 w-full h-full overflow-hidden bg-[#cfd9e6] text-slate-900">
      {viewMode === 'cinema' ? (
        <div className="fixed inset-0 w-full h-full overflow-hidden">
          <button
            type="button"
            onClick={() => setViewMode('game')}
            className="fixed top-3 left-3 z-50 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-xs font-semibold text-white shadow-lg cursor-pointer"
          >
            ← Back to Multiplayer Game
          </button>
          <iframe
            src="/squad_clash_3d_golden_meadow_edition.html"
            title="KOOPAL CLASH Cinema Cut"
            className="w-full h-full border-0 block"
            allow="autoplay; fullscreen"
          />
        </div>
      ) : authHydrating && !room && !isAuthenticatedOrGuest && !autostartRequested ? (
        <div
          data-testid="auth-hydrating-splash"
          className="fixed inset-0 w-full h-full bg-[#cfd9e6] flex flex-col items-center justify-center gap-3 text-slate-900 select-none"
        >
          <div className="px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-widest uppercase shadow-sm">
            KOOPAL CLASH
          </div>
          <div className="text-xs font-semibold text-slate-600 animate-pulse">
            Restoring account session...
          </div>
        </div>
      ) : !room && !isAuthenticatedOrGuest && !autostartRequested ? (
        <LoginScreen
          authLoading={authLoading}
          authError={authError}
          connectionStatus={connectionStatus}
          appVersion={APP_VERSION}
          onGoogleSignIn={handleGoogleSignIn}
          onPlayAsGuest={handlePlayAsGuest}
        />
      ) : !room ? (
        <LobbyLanding
          initialRoomCode={initialRoomCode}
          initialName={
            cloudUser?.displayName || activeAccount?.username || guestSession?.displayName || savedName
          }
          account={activeAccount}
          cloudUser={cloudUser}
          guestSession={guestSession}
          bonusCoins={f9BonusCoins}
          authLoading={authLoading}
          authError={authError}
          isAdmin={isAdmin}
          isPlaceholderConfig={isPlaceholderConfig}
          connectionStatus={connectionStatus}
          pingMs={pingMs}
          errorMessage={errorMessage}
          appVersion={APP_VERSION}
          previewFighterId={lobbyFighterId}
          previewSkinId={selectedSkin}
          unlockedSkins={unlockedSkins}
          equippedEmotes={equippedEmotes}
          onChangePreviewFighter={setLobbyFighterId}
          onSelectPreviewSkin={(fighterId, skinId) => handleEquipSkin(fighterId, skinId)}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onExitGuestToLogin={handleExitGuestToLogin}
          onOpenAdminMonitor={() => setShowAdminMonitor(true)}
          onOpenFirebaseGuide={() => setShowFirebaseGuide(true)}
          onLoginAccount={handleLoginAccount}
          onLogoutAccount={handleLogoutAccount}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onOpenCinemaCut={() => setViewMode('cinema')}
          onOpenShop={(fid, sid) => handleOpenShop(fid ?? lobbyFighterId, sid ?? selectedSkin, 'skins')}
          onOpenEmotes={() => handleOpenShop(lobbyFighterId, selectedSkin, 'emotes')}
          onOpenHudCustomizer={() => setHudCustomizerOpen(true)}
          onOpenFriends={() => setFriendsModalOpen(true)}
          onOpenLeaderboard={() => setLeaderboardModalOpen(true)}
          friendBadgeCount={socialBadgeCount}
          stagePaused={anyModalOpen}
          tsbOnlineCount={tsbOnlineCount}
          onJoinTsb={handleJoinTsb}
        />
      ) : room.phase === 'lobby' ? (
        <TekkenPickScreen
          room={room}
          playerId={playerId}
          account={activeAccount}
          cloudUser={cloudUser}
          guestSession={guestSession}
          bonusCoins={f9BonusCoins}
          isAdmin={isAdmin}
          pingMs={pingMs}
          errorMessage={errorMessage}
          selectedSkin={selectedSkin}
          unlockedSkins={unlockedSkins}
          chatMessages={chatMessages}
          unreadChatCount={unreadChatCount}
          chatOpen={chatOpen}
          onToggleChat={handleToggleChat}
          onSendChat={handleSendChat}
          onSelectFighter={(fighterId: FighterId) => {
            sendMsg({ type: 'room:selectFighter', fighterId });
            if (!isSkinUnlocked(unlockedSkins, fighterId, selectedSkin)) {
              setSelectedSkin('classic');
              sendMsg({ type: 'room:selectSkin', skinId: 'classic' });
            }
          }}
          onSelectSkin={(skinId: SkinId) => {
            if (!isSkinUnlocked(unlockedSkins, myRoomFighterId, skinId)) {
              handleOpenShop(myRoomFighterId, skinId);
              return;
            }
            setSelectedSkin(skinId);
            sendMsg({ type: 'room:selectSkin', skinId });
          }}
          onSelectMap={(mapId: MapId) => sendMsg({ type: 'room:selectMap', mapId })}
          onVoteMap={(mapId: MapId) => sendMsg({ type: 'room:voteMap', mapId })}
          onSelectMode={(gameMode: GameModeId) => sendMsg({ type: 'room:selectMode', gameMode })}
          onSetRounds={(winsToWin: 1 | 2 | 3) => sendMsg({ type: 'room:setRounds', winsToWin })}
          onToggleReady={(ready: boolean) => sendMsg({ type: 'room:setReady', ready })}
          onStartNow={() => sendMsg({ type: 'room:startVote' })}
          onOpenShop={handleOpenShop}
          onOpenFriends={() => setFriendsModalOpen(true)}
          friendBadgeCount={socialBadgeCount}
          onOpenAdminMonitor={() => setShowAdminMonitor(true)}
          onGoogleSignIn={handleGoogleSignIn}
          onLeave={handleLeave}
          stagePaused={anyModalOpen}
        />
      ) : room.phase === 'mapVote' ? (
        <MapVoteScreen
          room={room}
          playerId={playerId}
          onVoteMap={(mapId: MapId) => sendMsg({ type: 'room:voteMap', mapId })}
        />
      ) : (
        <div className="fixed inset-0 w-full h-full overflow-hidden animate-fade-in">
          <ArenaViewport
            mapId={room.mapId}
            roomPhase={room.phase}
            roomCountdown={room.countdown}
            roomWinnerId={room.winnerId}
            roomRoundWinnerId={room.roundWinnerId}
            playerId={playerId}
            targetId={targetId}
            lockOnEnabled={lockOnEnabled}
            snapshot={snapshot}
            liveSnapshotRef={liveSnapshotRef}
            pendingEvents={pendingEvents}
            onConsumeEvents={handleConsumeEvents}
            cameraYawRef={cameraYawRef}
            aimPitchRef={aimPitchRef}
            clockOffsetMsRef={clockOffsetMsRef}
            jitterMsRef={jitterMsRef}
            localControlRef={localControlRef}
            aimPreviewRef={aimPreviewRef}
            cursorWorldRef={cursorWorldRef}
            isLocalMatch={isLocalMatch}
            qualityPreset={qualityPreset}
            onPerfStats={handlePerfStats}
            onCanvasAttack={handleCanvasAttack}
            onCancelAim={handleCancelAim}
            onSpawnDamagePopup={handleSpawnDamagePopup}
            onHitFlash={handleHitFlash}
            onScreenTint={handleScreenTint}
            onOrbIndicators={setOrbIndicators}
            shiftLockEnabled={room.gameMode === 'tsb_battlegrounds' && tsbShiftLock}
            tsbOrbitRef={tsbOrbitRef}
            showTsbHitboxes={room.gameMode === 'tsb_battlegrounds' && showTsbHitboxes}
          />
          {screenTint && (
            <div
              key={screenTint.id}
              aria-hidden="true"
              className="fixed inset-0 z-20 pointer-events-none animate-screen-tint"
              style={{
                background: SCREEN_TINT_STYLES[screenTint.kind],
                ['--tint-dur' as string]: `${screenTint.durationMs}ms`,
              }}
            />
          )}
          {room.gameMode === 'tsb_battlegrounds' ? (
            <TsbCombatHUD
              room={room}
              playerId={playerId}
              snapshot={snapshot}
              coins={activeCoins}
              onlineCount={tsbOnlineCount}
              shiftLockEnabled={tsbShiftLock}
              frontDashStyle={tsbFrontDashStyle}
              showHitboxes={showTsbHitboxes}
              cameraYawRef={cameraYawRef}
              tsbOrbitRef={tsbOrbitRef}
              damagePopups={damagePopups}
              hitFlash={hitFlash}
              chatMessages={chatMessages}
              unreadChatCount={unreadChatCount}
              chatOpen={chatOpen}
              equippedEmotes={equippedEmotes}
              onToggleChat={handleToggleChat}
              onSendChat={handleSendChat}
              onToggleShiftLock={handleToggleTsbShiftLock}
              onChangeFrontDashStyle={handleChangeTsbFrontDashStyle}
              onToggleShowHitboxes={handleToggleShowTsbHitboxes}
              onMoveInput={handleMoveInput}
              onJump={handleJump}
              onJumpHeldChange={handleTsbJumpHeldChange}
              onBlockHoldChange={handleBlockHoldChange}
              onTsbM1={handleTsbM1}
              onTsbDash={handleTsbDash}
              onCastAbility={handleCastAbility}
              onThrowDebris={handleTsbThrowDebris}
              onSwitchCharacter={handleTsbSwitchCharacter}
              onSetDummyMode={handleTsbDummyMode}
              onSetAiCount={handleTsbAiCount}
              onEmote={handleEmote}
              onLeave={handleLeave}
            />
          ) : (
            <>
              <MobileCombatHUD
                room={room}
                playerId={playerId}
                account={activeAccount}
                cloudUser={cloudUser}
                isAdmin={isAdmin}
                lastCoinReward={lastCoinReward}
                pingMs={pingMs}
                perfStatsRef={perfStatsRef}
                pingMsRef={pingMsRef}
                subscribePerfStats={subscribePerfStats}
                isLocalMatch={isLocalMatch}
                snapshot={snapshot}
                targetId={targetId}
                lockOnEnabled={lockOnEnabled}
                cameraYawRef={cameraYawRef}
                aimPreviewRef={aimPreviewRef}
                cursorWorldRef={cursorWorldRef}
                cancelAimTriggerSeq={cancelAimTriggerSeq}
                damagePopups={damagePopups}
                hitFlash={hitFlash}
                orbIndicators={orbIndicators}
                chatMessages={chatMessages}
                unreadChatCount={unreadChatCount}
                chatOpen={chatOpen}
                onToggleChat={handleToggleChat}
                onSendChat={handleSendChat}
                onSelectTarget={setTargetId}
                onToggleLockOn={handleToggleLockOn}
                onMoveInput={handleMoveInput}
                onJump={handleJump}
                onToggleFlight={handleToggleFlight}
                onDash={handleDash}
                onGrab={handleGrab}
                onDomainActivate={handleDomainActivate}
                onDomainClashMash={handleDomainClashMash}
                onClashPick={handleClashPick}
                onBlockHoldChange={handleBlockHoldChange}
                onCastAbility={handleCastAbility}
                onUseItem={handleUseItem}
                onNpcDialogue={handleNpcDialogue}
                onAimUpdate={handleAimUpdate}
                onTrainingConfig={handleTrainingConfig}
                onDebugAction={handleAwakeningDebug}
                onOpenAdminMonitor={handleOpenAdminMonitor}
                onSelectMode={(gameMode: GameModeId) => sendMsg({ type: 'room:selectMode', gameMode })}
                onSetRounds={(winsToWin: 1 | 2 | 3) => sendMsg({ type: 'room:setRounds', winsToWin })}
                onRematch={handleRematch}
                onLeave={handleLeave}
                hudLayout={activeHudLayout}
                equippedEmotes={equippedEmotes}
                onEmote={handleEmote}
                qualityPreset={qualityPreset}
                onChangeQualityPreset={handleChangeQualityPreset}
              />
              <DomainCutInOverlay banner={domainCutIn} />
              {room.phase === 'combat' &&
                snapshot?.awakeningPhase === 'CUTSCENE' &&
                snapshot.awakeningCutscene && (
                  <CutsceneOverlay
                    cutscene={snapshot.awakeningCutscene}
                    playerId={playerId}
                    onMash={handleAwakeningMash}
                    onSkip={handleAwakeningSkip}
                  />
                )}
              {debugOpen && room.phase === 'combat' && snapshot && (
                <div className="relative z-[60]">
                  <AwakeningDebugPanel
                    awakeningPhase={snapshot.awakeningPhase}
                    matchTime={snapshot.matchTime}
                    cutsceneClock={snapshot.awakeningCutscene?.clockSec ?? null}
                    onAction={handleAwakeningDebug}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Non-blocking Screen Transition Curtain Overlay */}
      <ScreenTransition
        transitionKey={screenTrans.key}
        label={screenTrans.label}
        sublabel={screenTrans.sublabel}
        accentHex={screenTrans.accentHex}
      />

      {/* Modals: Admin Monitor (authorized admin emails only) & Firebase Setup Guide */}
      <AdminMonitorModal
        open={showAdminMonitor}
        currentUserEmail={cloudUser?.email}
        onClose={() => setShowAdminMonitor(false)}
      />
      <FirebaseSetupModal
        open={showFirebaseGuide}
        onClose={() => setShowFirebaseGuide(false)}
        onContinueLocalFallback={() => {
          handleLoginAccount('GuestFighter');
        }}
      />
      <SkinShopModal
        open={shopModal.open}
        coins={activeCoins}
        unlockedSkins={unlockedSkins}
        equippedFighterId={myRoomFighterId}
        equippedSkinId={selectedSkin}
        initialFighterId={shopModal.fighterId}
        initialSkinId={shopModal.skinId}
        initialTab={shopModal.tab ?? 'skins'}
        unlockedEmotes={unlockedEmotes}
        equippedEmotes={equippedEmotes}
        onPurchase={handlePurchaseSkin}
        onEquip={handleEquipSkin}
        onPurchaseEmote={handlePurchaseEmote}
        onEquipEmoteSlot={handleEquipEmoteSlot}
        onClose={() => setShopModal({ open: false })}
      />
      <CommandConsoleModal
        open={commandOpen}
        coins={activeCoins}
        profileLabel={
          cloudUser?.displayName || activeAccount?.username || guestSession?.displayName || 'Guest'
        }
        inCombat={Boolean(room && room.phase === 'combat' && snapshot)}
        debugOpen={debugOpen}
        onGiveCoins={handleGrantF9Coins}
        onToggleCombatDebug={() => setDebugOpen((v) => !v)}
        onClose={() => setCommandOpen(false)}
      />
      <HudCustomizerModal
        open={hudCustomizerOpen}
        initialLayout={activeHudLayout}
        isCloudSynced={Boolean(cloudUser)}
        onSave={handleSaveHudLayout}
        onClose={() => setHudCustomizerOpen(false)}
      />
      <FriendsModal
        open={friendsModalOpen}
        myProfile={cloudUser}
        friends={friendsList}
        incomingRequests={incomingFriendReqs}
        outgoingRequests={outgoingFriendReqs}
        leaderboardEntries={leaderboardEntries}
        currentRoom={room}
        selectedMode={selectedMode}
        isGoogleSignedIn={Boolean(cloudUser)}
        onGoogleSignIn={handleGoogleSignIn}
        onSendFriendRequest={handleSendFriendReq}
        onAddFriendByName={handleAddFriendByName}
        onRespondFriendRequest={handleRespondFriendReq}
        onRemoveFriend={handleRemoveFriend}
        onInviteFriend={handleInviteFriend}
        onAskToJoinFriend={handleAskToJoinFriend}
        onClose={() => setFriendsModalOpen(false)}
      />
      <LeaderboardModal
        open={leaderboardModalOpen}
        entries={leaderboardEntries}
        myUid={cloudUser?.uid}
        friendUids={friendUids}
        pendingOutgoingUids={pendingOutgoingFriendUids}
        isGoogleSignedIn={Boolean(cloudUser)}
        onAddFriend={async (entry) => {
          await handleSendFriendReq({ uid: entry.uid, displayName: entry.displayName });
        }}
        onGoogleSignIn={handleGoogleSignIn}
        onClose={() => setLeaderboardModalOpen(false)}
      />
      <InviteToastBanner
        invites={incomingRoomInvites}
        onAcceptInvite={handleAcceptRoomInvite}
        onDeclineInvite={handleDeclineRoomInvite}
      />
      <PermanentNameModal
        open={mustLockPermanentName}
        profile={cloudUser}
        onSubmitName={handleLockPermanentName}
        onSignOut={handleGoogleSignOut}
      />
      <LandscapeLockGate
        active={isPortrait}
        isAdminOpen={showAdminMonitor}
      />
      <TutorialModal
        open={tutorialModalOpen}
        onClose={() => setTutorialModalOpen(false)}
        onCompleteTutorial={handleCompleteTutorial}
      />
    </main>
  );
}
