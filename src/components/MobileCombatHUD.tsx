import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bomb,
  Coins,
  Crosshair,
  Crown,
  Feather,
  Flame,
  Hand,
  LogOut,
  MessageCircle,
  Orbit,
  Package,
  RotateCcw,
  Shield,
  ShieldCheck,
  Skull,
  SlidersHorizontal,
  Smile,
  Snowflake,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import {
  ASCENDED_ABILITIES,
  AbilitySlot,
  ArenaActorState,
  ArenaSnapshot,
  AwakeningDebugAction,
  CombatMoveType,
  FIGHTER_BY_ID,
  FighterId,
  GAME_MODES,
  GAME_MODE_BY_ID,
  GameModeId,
  JM_SECRET_ABILITY,
  KoCause,
  MAP_BY_ID,
  RoomChatMessage,
  RoomState,
  TACTICAL_ITEMS_BY_KIND,
  TacticalItemKind,
  TrainingConfig,
  hasAscendedAbility,
  isJtinsullenTag,
} from '../shared/gameData.ts';
import { computePodiumStandings } from '../game/podiumScene.ts';
import {
  DEFAULT_EQUIPPED_EMOTES,
  EmoteId,
  MAX_EQUIPPED_EMOTES,
} from '../shared/emotes.ts';
import { soundEngine } from '../game/soundEngine.ts';
import { AWAKENING_CONFIG, getAwakenedAbility } from '../shared/awakeningConfig.ts';
import { DOMAIN_CONFIGS } from '../game/domainLogic.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';
import { getGunWeaponSpec, isGunHavocMode } from '../game/gunHavocLogic.ts';
import { shouldViewerSeeActor } from '../game/mapLogic.ts';
import {
  SKILL_HOLD_TIME_MS,
  computeAwakeningOrbCountdownSec,
  computeCountdownStep,
  computeHudScale,
  computeSwipeAimPoint,
  selectNearestTarget,
  shouldEnterDragAim,
} from '../game/combatMath.ts';
import type { CoinRewardBreakdown, UserAccount } from '../game/accountStore.ts';
import type { CloudUserProfile } from '../game/firebaseUsers.ts';
import { ArenaMinimap } from './ArenaMinimap.tsx';
import { EmoteWheelOverlay, resolveEmoteWheelSlice } from './EmoteWheelOverlay.tsx';
import { FullscreenControls } from './FullscreenControls.tsx';
import { MusicToggleButton } from './MusicToggleButton.tsx';
import { RoomChatBox } from './RoomChatBox.tsx';
import type { DamagePopup, HitFlashInfo, OrbScreenIndicator } from './ArenaViewport.tsx';
import type { AimPreviewState } from '../game/vfxManager.ts';
import {
  CustomHudLayout,
  HudControlId,
  resolveHudControlTransform,
} from '../shared/hudLayout.ts';
import type { QualityPreset } from '../game/perfConfig.ts';

const LIGHT_TEXT_BY_FIGHTER: Record<FighterId, string> = {
  jm: '#b45309',
  marjohn: '#0369a1',
  prime: '#be123c',
  damen: '#b45309',
  khen: '#7e22ce',
};

interface MobileCombatHUDProps {
  room: RoomState;
  playerId: string;
  account?: UserAccount | null;
  cloudUser?: CloudUserProfile | null;
  isAdmin?: boolean;
  lastCoinReward?: CoinRewardBreakdown | null;
  pingMs: number | null;
  fps?: number;
  frameTimeMs?: number;
  perfStatsRef?: React.MutableRefObject<{ fps: number; frameTimeMs: number; drawCalls: number }>;
  pingMsRef?: React.MutableRefObject<number | null>;
  subscribePerfStats?: (fn: () => void) => () => void;
  isLocalMatch?: boolean;
  snapshot: ArenaSnapshot | null;
  targetId: string | null;
  lockOnEnabled: boolean;
  cameraYawRef: React.MutableRefObject<number>;
  aimPreviewRef?: React.MutableRefObject<AimPreviewState>;
  cursorWorldRef?: React.MutableRefObject<{ x: number; z: number; active: boolean }>;
  cancelAimTriggerSeq?: number;
  damagePopups: DamagePopup[];
  hitFlash: HitFlashInfo | null;
  orbIndicators?: OrbScreenIndicator[];
  chatMessages: RoomChatMessage[];
  unreadChatCount: number;
  chatOpen: boolean;
  onToggleChat: () => void;
  onSendChat: (text: string) => void;
  onSelectTarget: (targetId: string | null) => void;
  onToggleLockOn?: () => void;
  onMoveInput: (moveX: number, moveZ: number) => void;
  onJump: () => void;
  onToggleFlight: () => void;
  onDash: () => void;
  onGrab: () => void;
  onDomainActivate?: () => void;
  onDomainClashMash?: () => void;
  onClashPick: (clashId: string, choice: CombatMoveType) => void;
  onBlockHoldChange: (held: boolean) => void;
  onCastAbility: (
    slot: AbilitySlot,
    holdHeavy?: boolean,
    aimPayload?: { aimX?: number; aimZ?: number; isHoldVariant?: boolean }
  ) => void;
  onUseItem?: (aimX?: number, aimZ?: number) => void;
  onNpcDialogue?: (choice: 'fight' | 'bye') => void;
  onAimUpdate?: (aimX: number, aimZ: number) => void;
  onTrainingConfig?: (cfg: Partial<TrainingConfig> & { resetDummyDps?: boolean }) => void;
  onDebugAction?: (action: AwakeningDebugAction) => void;
  onOpenAdminMonitor?: () => void;
  onSelectMode?: (gameMode: GameModeId) => void;
  onSetRounds?: (winsToWin: 1 | 2 | 3) => void;
  onRematch: () => void;
  onLeave: () => void;
  hudLayout?: CustomHudLayout | null;
  equippedEmotes?: EmoteId[];
  onEmote?: (emoteId: EmoteId | null) => void;
  qualityPreset?: QualityPreset;
  onChangeQualityPreset?: (preset: QualityPreset) => void;
}

const KO_CAUSE_LABELS: Record<KoCause, string> = {
  parry: 'Counter Execution',
  ultimate: 'Ultimate Finish',
  combo: 'Combo Obliteration',
  clash: 'Clash Breaker KO',
  grab: 'Grab Slam KO',
  ring: 'Storm Ring KO',
  lava: 'Molten Lava Burn',
  train: 'Shibuya Express KO',
  lightning: 'Storm Lightning Strike',
  collapse: 'Dust Collapse KO',
  normal: 'Arena KO',
};

function getAbilitySpec(fighterId: FighterId, slot: AbilitySlot, awakened = false) {
  if (slot === 5) return JM_SECRET_ABILITY;
  if (slot === 7) return ASCENDED_ABILITIES[fighterId];
  if (awakened || slot === 6) {
    const aw = getAwakenedAbility(fighterId, slot);
    if (aw) {
      return {
        ...aw,
        manaCost: aw.chiCost,
        staminaCost: 0,
      };
    }
  }
  const fallbackIdx = slot === 6 ? 4 : slot;
  return FIGHTER_BY_ID[fighterId].abilities[fallbackIdx] ?? FIGHTER_BY_ID[fighterId].abilities[0];
}

function getPassiveSummary(actor: ArenaActorState, isGunHavoc = false): { label: string; active: boolean } {
  if (isGunHavoc) {
    const gSpec = getGunWeaponSpec(actor.gunId);
    if (gSpec.isMelee || (actor.gunAmmo ?? 0) <= 0) {
      return { label: 'KNIFE · LOOT CHESTS', active: true };
    }
    return {
      label: `${gSpec.shortLabel} ${actor.gunAmmo ?? 0}/${actor.gunMaxAmmo ?? gSpec.maxAmmo}`,
      active: true,
    };
  }
  if (actor.fighterId === 'jm') {
    if (actor.isFlying) {
      return { label: `SKY FLIGHT ${(actor.flightRemaining ?? 0).toFixed(1)}s`, active: true };
    }
    if ((actor.flightCooldown ?? 0) > 0.05) {
      return { label: `FLIGHT CD ${(actor.flightCooldown ?? 0).toFixed(1)}s`, active: false };
    }
    return { label: 'SKY FLIGHT READY', active: true };
  }
  if (actor.fighterId === 'damen') {
    if ((actor.speedBoostTimer ?? 0) > 0.05) {
      return { label: `QUICK-DRAW ${(actor.speedBoostTimer ?? 0).toFixed(1)}s`, active: true };
    }
    return { label: 'QUICK-DRAW STEP', active: false };
  }
  if (actor.fighterId === 'marjohn') {
    return {
      label: actor.passiveStacks > 0 ? `GALE DRIFT ×${actor.passiveStacks}` : 'GALE DRIFT',
      active: !actor.grounded || actor.passiveStacks > 0,
    };
  }
  if (actor.fighterId === 'prime') {
    if (actor.superArmor) {
      return { label: 'SUPER ARMOR!', active: true };
    }
    return { label: 'JUGGERNAUT -15% KB', active: false };
  }
  if ((actor.speedBoostTimer ?? 0) > 0.05) {
    return { label: `SHADOW SPD ${(actor.speedBoostTimer ?? 0).toFixed(1)}s`, active: true };
  }
  return { label: 'BACKSTAB +20%', active: true };
}

export const MobileCombatHUD: React.FC<MobileCombatHUDProps> = React.memo(({
  room,
  playerId,
  account = null,
  cloudUser = null,
  isAdmin = false,
  lastCoinReward = null,
  pingMs,
  fps = 60,
  frameTimeMs = 16.7,
  perfStatsRef,
  pingMsRef,
  subscribePerfStats,
  isLocalMatch = false,
  snapshot,
  targetId,
  lockOnEnabled,
  cameraYawRef,
  aimPreviewRef,
  cursorWorldRef,
  cancelAimTriggerSeq = 0,
  damagePopups,
  hitFlash,
  orbIndicators = [],
  chatMessages,
  unreadChatCount,
  chatOpen,
  onToggleChat,
  onSendChat,
  onSelectTarget,
  onToggleLockOn: _onToggleLockOn,
  onMoveInput,
  onJump,
  onToggleFlight,
  onDash,
  onGrab,
  onDomainActivate,
  onDomainClashMash,
  onClashPick,
  onBlockHoldChange,
  onCastAbility,
  onUseItem,
  onNpcDialogue,
  onAimUpdate,
  onTrainingConfig,
  onDebugAction,
  onOpenAdminMonitor,
  onSelectMode,
  onSetRounds,
  onRematch,
  onLeave,
  hudLayout = null,
  equippedEmotes = DEFAULT_EQUIPPED_EMOTES,
  onEmote,
  qualityPreset = 'auto',
  onChangeQualityPreset,
}) => {
  const [muted, setMuted] = useState(soundEngine.muted);
  const [hpShakeKey, setHpShakeKey] = useState<number>(0);
  const [mashPulseKey, setMashPulseKey] = useState<number>(0);
  const [isCompactScreen, setIsCompactScreen] = useState(false);
  const [isNarrowPortrait, setIsNarrowPortrait] = useState(false);
  const [hudScale, setHudScale] = useState(1);
  const [npcByeDismissed, setNpcByeDismissed] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [victoryDetailsOpen, setVictoryDetailsOpen] = useState(false);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [emoteWheelMode, setEmoteWheelMode] = useState<'hold' | 'tap'>('tap');
  const [hoveredEmoteSlice, setHoveredEmoteSlice] = useState<number | null>(null);
  const lastCountdownStepRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<RoomState['phase']>(room.phase);
  const [aimOverlay, setAimOverlay] = useState<{
    slot: AbilitySlot;
    label: string;
    cancelled: boolean;
    cx: number;
    cy: number;
  } | null>(null);

  const fpsSpanRef = useRef<HTMLSpanElement | null>(null);
  const frameMsSpanRef = useRef<HTMLSpanElement | null>(null);
  const pingSpanRef = useRef<HTMLSpanElement | null>(null);
  const prevHpRef = useRef<number | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyVec = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const keysPressed = useRef<Set<string>>(new Set());
  const blockPointerId = useRef<number | null>(null);
  const jumpPointerId = useRef<number | null>(null);
  const attackPointerId = useRef<number | null>(null);
  const m1SwipeRef = useRef<{
    pointerId: number;
    cx: number;
    cy: number;
    downAt: number;
    aimMode: boolean;
    maxDragDist: number;
    cancelled: boolean;
    aimX: number;
    aimZ: number;
    shiftHeld: boolean;
  } | null>(null);

  // Tap vs Hold-Drag aiming controller for Skills & Ultimates
  const aimKnobRef = useRef<HTMLDivElement | null>(null);
  const aimGestureRef = useRef<{
    slot: AbilitySlot;
    pointerId: number;
    cx: number;
    cy: number;
    downAt: number;
    holdMode: boolean;
    maxDragDist: number;
    cancelled: boolean;
    aimX: number;
    aimZ: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  // Keyboard hold-to-aim tracking (hold skill key >= 150ms to project live 3D floor aim outline)
  const kbAimRef = useRef<{
    slot: AbilitySlot;
    code: string;
    holdMode: boolean;
    cancelled: boolean;
    aimX: number;
    aimZ: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  // Tactical Item [E] hold/drag aiming state (for arc throwables)
  const itemGestureRef = useRef<{
    kind: TacticalItemKind;
    pointerId: number;
    cx: number;
    cy: number;
    downAt: number;
    holdMode: boolean;
    maxDragDist: number;
    cancelled: boolean;
    aimX: number;
    aimZ: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  const kbItemAimRef = useRef<{
    kind: TacticalItemKind;
    cancelled: boolean;
    aimX: number;
    aimZ: number;
  } | null>(null);

  const myActor = snapshot?.actors.find((a) => a.playerId === playerId) ?? null;
  const dummyActor = snapshot?.actors.find((a) => a.isDummy) ?? null;
  const mySpec = myActor ? FIGHTER_BY_ID[myActor.fighterId] : FIGHTER_BY_ID.jm;
  const isGunHavoc = isGunHavocMode(snapshot?.gameMode ?? room.gameMode);
  const myGunSpec = getGunWeaponSpec(myActor?.gunId);
  const showSecretSolar = Boolean(
    !isGunHavoc && myActor && myActor.fighterId === 'jm' && isJtinsullenTag(myActor.name)
  );
  const showAscendedAbility = Boolean(!isGunHavoc && myActor && hasAscendedAbility(myActor.skinId));

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const isGunHavocRef = useRef(isGunHavoc);
  isGunHavocRef.current = isGunHavoc;
  const targetIdRef = useRef(targetId);
  targetIdRef.current = targetId;
  const lockOnEnabledRef = useRef(lockOnEnabled);
  lockOnEnabledRef.current = lockOnEnabled;
  const myActorRef = useRef(myActor);
  myActorRef.current = myActor;
  const showSecretSolarRef = useRef(showSecretSolar);
  showSecretSolarRef.current = showSecretSolar;
  const showAscendedAbilityRef = useRef(showAscendedAbility);
  showAscendedAbilityRef.current = showAscendedAbility;
  const onCastAbilityRef = useRef(onCastAbility);
  onCastAbilityRef.current = onCastAbility;
  const onUseItemRef = useRef(onUseItem);
  onUseItemRef.current = onUseItem;
  const onAimUpdateRef = useRef(onAimUpdate);
  onAimUpdateRef.current = onAimUpdate;
  const isHost = room.hostId === playerId;
  const activeClash = snapshot?.activeClash ?? null;
  const clashInvolvesMe =
    activeClash && (activeClash.playerAId === playerId || activeClash.playerBId === playerId);
  const myClashChoice =
    clashInvolvesMe && activeClash
      ? activeClash.playerAId === playerId
        ? activeClash.choiceA
        : activeClash.choiceB
      : null;
  const activeHeadlock = snapshot?.activeHeadlock ?? null;
  const headlockInvolvesMe =
    activeHeadlock && (activeHeadlock.grabberId === playerId || activeHeadlock.victimId === playerId);
  const activeDomain = snapshot?.activeDomain ?? null;
  const castingDomain = snapshot?.castingDomain ?? null;
  const activeDomainClash = snapshot?.activeDomainClash ?? null;
  const domainClashInvolvesMe = Boolean(
    activeDomainClash &&
      (activeDomainClash.p1Id === playerId || activeDomainClash.p2Id === playerId)
  );
  const domainClashInvolvesMeRef = useRef(domainClashInvolvesMe);
  domainClashInvolvesMeRef.current = domainClashInvolvesMe;
  const onDomainActivateRef = useRef(onDomainActivate);
  onDomainActivateRef.current = onDomainActivate;
  const onDomainClashMashRef = useRef(onDomainClashMash);
  onDomainClashMashRef.current = onDomainClashMash;
  const normalizedEquippedEmotes: EmoteId[] = Array.from(
    { length: MAX_EQUIPPED_EMOTES },
    (_, i) => equippedEmotes[i] ?? DEFAULT_EQUIPPED_EMOTES[i]
  );
  const equippedEmotesRef = useRef<EmoteId[]>(normalizedEquippedEmotes);
  equippedEmotesRef.current = normalizedEquippedEmotes;
  const onEmoteRef = useRef(onEmote);
  onEmoteRef.current = onEmote;
  const emoteWheelOpenRef = useRef(emoteWheelOpen);
  const emoteWheelModeRef = useRef(emoteWheelMode);
  const hoveredEmoteSliceRef = useRef<number | null>(hoveredEmoteSlice);
  useEffect(() => {
    emoteWheelOpenRef.current = emoteWheelOpen;
  }, [emoteWheelOpen]);
  useEffect(() => {
    emoteWheelModeRef.current = emoteWheelMode;
  }, [emoteWheelMode]);
  useEffect(() => {
    hoveredEmoteSliceRef.current = hoveredEmoteSlice;
  }, [hoveredEmoteSlice]);

  // Live DOM updates for FPS / Frame Time / Ping badge (zero 500ms React tree re-renders)
  useEffect(() => {
    const syncPerfDom = () => {
      const stats = perfStatsRef?.current;
      const curFps = stats ? stats.fps : fps;
      const curFrameMs = stats ? stats.frameTimeMs : frameTimeMs;
      const curPing = pingMsRef ? pingMsRef.current : pingMs;
      if (fpsSpanRef.current) {
        fpsSpanRef.current.textContent = `${curFps} FPS`;
        fpsSpanRef.current.className =
          curFps >= 50 ? 'text-emerald-400' : curFps >= 30 ? 'text-amber-300' : 'text-rose-400';
      }
      if (frameMsSpanRef.current) {
        frameMsSpanRef.current.textContent = `${curFrameMs.toFixed(1)}ms`;
      }
      if (pingSpanRef.current) {
        pingSpanRef.current.textContent = isLocalMatch
          ? 'LOCAL (0ms)'
          : curPing !== null && curPing !== undefined
          ? `${curPing}ms`
          : '--';
      }
    };
    syncPerfDom();
    if (!subscribePerfStats) return;
    return subscribePerfStats(syncPerfDom);
  }, [subscribePerfStats, perfStatsRef, pingMsRef, fps, frameTimeMs, pingMs, isLocalMatch]);

  // Impact shake when taking a hit (HP trail runs purely on GPU CSS transition)
  useEffect(() => {
    if (!myActor) return;
    if (prevHpRef.current !== null && myActor.hp < prevHpRef.current - 2) {
      setHpShakeKey((k) => k + 1);
    }
    prevHpRef.current = myActor.hp;
  }, [myActor?.hp]);

  // Play escalating countdown ticks (5-4-3-2-1), fightHorn on combat start, and victory fanfare on roundEnd
  useEffect(() => {
    if (room.phase === 'countdown') {
      const step = computeCountdownStep(room.countdown);
      if (step > 0 && lastCountdownStepRef.current !== step) {
        lastCountdownStepRef.current = step;
        soundEngine.playCountdownTick(step);
      }
    } else if (room.phase === 'combat' && prevPhaseRef.current === 'countdown') {
      lastCountdownStepRef.current = null;
      soundEngine.play('fightHorn');
    } else if (room.phase === 'roundEnd' && prevPhaseRef.current !== 'roundEnd') {
      lastCountdownStepRef.current = null;
      soundEngine.play('victory');
    } else if (room.phase !== 'combat') {
      lastCountdownStepRef.current = null;
    }
    if (room.phase !== 'victory') {
      setVictoryDetailsOpen(false);
    }
    prevPhaseRef.current = room.phase;
  }, [room.phase, room.countdown]);

  // Responsive viewport detection & dynamic HUD scaling (mobile portrait, landscape & desktop)
  useEffect(() => {
    const check = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      setIsCompactScreen(vw < 900 || vh < 540);
      setIsNarrowPortrait(vw < 430);
      setHudScale(computeHudScale(vw, vh, isCoarse));
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    window.visualViewport?.addEventListener('resize', check);
    document.addEventListener('fullscreenchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      window.visualViewport?.removeEventListener('resize', check);
      document.removeEventListener('fullscreenchange', check);
    };
  }, []);

  // Re-arm Temple NPC dialogue whenever leaving range or resetting combat
  useEffect(() => {
    const npc = snapshot?.templeNpc;
    if (room.phase !== 'combat' || !npc || !npc.active || npc.hostile || npc.defeated || !myActor) {
      if (npcByeDismissed) setNpcByeDismissed(false);
      return;
    }
    const dist = Math.hypot(myActor.x - npc.x, myActor.z - npc.z);
    if (dist > 6.5 && npcByeDismissed) {
      setNpcByeDismissed(false);
    }
  }, [room.phase, snapshot?.templeNpc, myActor, npcByeDismissed]);

  const computeKeyboardAimCoords = (slot: AbilitySlot) => {
    const actorsList = snapshotRef.current?.actors ?? [];
    const actor = actorsList.find((a) => a.playerId === playerId);
    if (!actor) return null;
    const ab = getAbilitySpec(actor.fighterId, slot, actor.awakened);
    const aimRange = ab.aimRange ?? 8.5;

    let dirX = Math.sin(actor.rotY);
    let dirZ = Math.cos(actor.rotY);
    let reach = ab.aimKind === 'point' ? Math.min(aimRange, 6.2) : aimRange;

    const cursorWorld = cursorWorldRef?.current;
    if (cursorWorld && cursorWorld.active) {
      const cdx = cursorWorld.x - actor.x;
      const cdz = cursorWorld.z - actor.z;
      const cDist = Math.hypot(cdx, cdz);
      if (cDist > 0.05) {
        dirX = cdx / cDist;
        dirZ = cdz / cDist;
        reach = ab.aimKind === 'point' ? Math.min(aimRange, cDist) : aimRange;
      }
      return {
        actor,
        ab,
        aimRange,
        aimX: actor.x + dirX * reach,
        aimZ: actor.z + dirZ * reach,
      };
    }

    let aimTarget: ArenaActorState | null = null;
    if (lockOnEnabledRef.current) {
      const activeMode = snapshotRef.current?.gameMode ?? 'classic';
      const visibleActors = actorsList.filter((a) => shouldViewerSeeActor(a, actor, activeMode));
      if (targetIdRef.current) {
        aimTarget =
          visibleActors.find((a) => a.playerId === targetIdRef.current && !a.isKO) ?? null;
      }
      if (!aimTarget) {
        aimTarget = selectNearestTarget(
          actor.x,
          actor.z,
          actor.playerId,
          visibleActors,
          Math.max(aimRange + 4.5, 15.5)
        );
      }
    }

    const keys = keysPressed.current;
    let kx = 0;
    let ky = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      const sx = kx / len;
      const sy = ky / len;
      const yaw = cameraYawRef.current;
      const forward = -sy;
      const right = sx;
      dirX = forward * Math.sin(yaw) + right * -Math.cos(yaw);
      dirZ = forward * Math.cos(yaw) + right * Math.sin(yaw);
    } else if (aimTarget) {
      const tdx = aimTarget.x - actor.x;
      const tdz = aimTarget.z - actor.z;
      const dist = Math.hypot(tdx, tdz);
      if (dist > 0.08) {
        dirX = tdx / dist;
        dirZ = tdz / dist;
        if (ab.aimKind === 'point') {
          reach = Math.max(1.5, Math.min(aimRange, dist));
        }
      }
    }

    return {
      actor,
      ab,
      aimRange,
      aimX: actor.x + dirX * reach,
      aimZ: actor.z + dirZ * reach,
    };
  };

  const computeItemAimCoords = (aimRange = 11.5) => {
    const actorsList = snapshotRef.current?.actors ?? [];
    const actor = actorsList.find((a) => a.playerId === playerId);
    if (!actor) return null;

    let dirX = Math.sin(actor.rotY);
    let dirZ = Math.cos(actor.rotY);
    let reach = Math.min(aimRange, 8.2);

    const cursorWorld = cursorWorldRef?.current;
    if (cursorWorld && cursorWorld.active) {
      const cdx = cursorWorld.x - actor.x;
      const cdz = cursorWorld.z - actor.z;
      const cDist = Math.hypot(cdx, cdz);
      if (cDist > 0.05) {
        dirX = cdx / cDist;
        dirZ = cdz / cDist;
        reach = Math.max(2.0, Math.min(aimRange, cDist));
      }
      return {
        actor,
        aimX: actor.x + dirX * reach,
        aimZ: actor.z + dirZ * reach,
      };
    }

    const keys = keysPressed.current;
    let kx = 0;
    let ky = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      const sx = kx / len;
      const sy = ky / len;
      const yaw = cameraYawRef.current;
      const forward = -sy;
      const right = sx;
      dirX = forward * Math.sin(yaw) + right * -Math.cos(yaw);
      dirZ = forward * Math.cos(yaw) + right * Math.sin(yaw);
    } else if (lockOnEnabledRef.current) {
      const activeMode = snapshotRef.current?.gameMode ?? 'classic';
      const visibleActors = actorsList.filter((a) => shouldViewerSeeActor(a, actor, activeMode));
      const locked = targetIdRef.current
        ? visibleActors.find((a) => a.playerId === targetIdRef.current && !a.isKO) ?? null
        : selectNearestTarget(actor.x, actor.z, actor.playerId, visibleActors, aimRange + 3.5);
      if (locked) {
        const tdx = locked.x - actor.x;
        const tdz = locked.z - actor.z;
        const dist = Math.hypot(tdx, tdz);
        if (dist > 0.1) {
          dirX = tdx / dist;
          dirZ = tdz / dist;
          reach = Math.max(2.0, Math.min(aimRange, dist));
        }
      }
    }

    return {
      actor,
      aimX: actor.x + dirX * reach,
      aimZ: actor.z + dirZ * reach,
    };
  };

  const cancelActiveAim = () => {
    if (aimGestureRef.current) {
      if (aimGestureRef.current.timer) clearTimeout(aimGestureRef.current.timer);
      aimGestureRef.current = null;
      setAimOverlay(null);
    }
    if (itemGestureRef.current) {
      if (itemGestureRef.current.timer) clearTimeout(itemGestureRef.current.timer);
      itemGestureRef.current = null;
      setAimOverlay(null);
    }
    if (m1SwipeRef.current) {
      m1SwipeRef.current = null;
      setAimOverlay(null);
    }
    if (kbAimRef.current) {
      if (kbAimRef.current.timer) clearTimeout(kbAimRef.current.timer);
      kbAimRef.current.cancelled = true;
      kbAimRef.current.holdMode = false;
    }
    if (kbItemAimRef.current) {
      kbItemAimRef.current.cancelled = true;
    }
    if (aimPreviewRef) {
      aimPreviewRef.current.active = false;
      aimPreviewRef.current.cancelled = false;
    }
  };

  useEffect(() => {
    if (cancelAimTriggerSeq > 0) {
      cancelActiveAim();
    }
  }, [cancelAimTriggerSeq]);

  // Reset all active touch/keyboard holds on blur, visibility loss, KO, or leaving combat
  const setJoyKnobTransform = (kx: number, ky: number) => {
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    }
  };

  const releaseAllControlsRef = useRef<(sendNeutral?: boolean) => void>(() => {});
  releaseAllControlsRef.current = (sendNeutral = true) => {
    if (joyPointerId.current !== null || joyVec.current.x !== 0 || joyVec.current.y !== 0) {
      joyPointerId.current = null;
      joyVec.current = { x: 0, y: 0 };
      setJoyKnobTransform(0, 0);
    }
    keysPressed.current.clear();
    if (blockPointerId.current !== null) {
      blockPointerId.current = null;
      onBlockHoldChange(false);
    }
    jumpPointerId.current = null;
    attackPointerId.current = null;
    if (kbAimRef.current?.timer) clearTimeout(kbAimRef.current.timer);
    kbAimRef.current = null;
    kbItemAimRef.current = null;
    setEmoteWheelOpen(false);
    setHoveredEmoteSlice(null);
    cancelActiveAim();
    if (sendNeutral) {
      onMoveInput(0, 0);
      onBlockHoldChange(false);
    }
  };

  useEffect(() => {
    if (room.phase !== 'combat' || myActor?.isKO) {
      releaseAllControlsRef.current(true);
    }
  }, [room.phase, myActor?.isKO]);

  // Global pointerup/pointercancel/blur safety net so lost mobile touches NEVER stay stuck
  useEffect(() => {
    const onGlobalPointerEnd = (e: PointerEvent) => {
      if (joyPointerId.current === e.pointerId) {
        joyPointerId.current = null;
        joyVec.current = { x: 0, y: 0 };
        setJoyKnobTransform(0, 0);
        onMoveInput(0, 0);
      }
      if (blockPointerId.current === e.pointerId) {
        blockPointerId.current = null;
        onBlockHoldChange(false);
      }
      if (jumpPointerId.current === e.pointerId) {
        jumpPointerId.current = null;
      }
      if (attackPointerId.current === e.pointerId) {
        attackPointerId.current = null;
      }
      if (m1SwipeRef.current?.pointerId === e.pointerId) {
        const g = m1SwipeRef.current;
        m1SwipeRef.current = null;
        setAimOverlay(null);
        if (aimPreviewRef) aimPreviewRef.current.active = false;
        if (e.type !== 'pointercancel' && !g.cancelled) {
          if (g.aimMode) {
            onCastAbility(0, g.shiftHeld, { aimX: g.aimX, aimZ: g.aimZ });
          } else {
            onCastAbility(0, g.shiftHeld);
          }
        }
      }
      if (aimGestureRef.current?.pointerId === e.pointerId) {
        const g = aimGestureRef.current;
        if (g.timer) clearTimeout(g.timer);
        aimGestureRef.current = null;
        setAimOverlay(null);
        if (aimPreviewRef) aimPreviewRef.current.active = false;
        if (e.type !== 'pointercancel' && !g.cancelled) {
          if (g.holdMode) {
            onCastAbility(g.slot, false, { aimX: g.aimX, aimZ: g.aimZ, isHoldVariant: true });
          } else {
            onCastAbility(g.slot, false);
          }
        }
      }
      if (itemGestureRef.current?.pointerId === e.pointerId) {
        const g = itemGestureRef.current;
        if (g.timer) clearTimeout(g.timer);
        itemGestureRef.current = null;
        setAimOverlay(null);
        if (aimPreviewRef) aimPreviewRef.current.active = false;
        if (e.type !== 'pointercancel' && !g.cancelled) {
          onUseItemRef.current?.(g.aimX, g.aimZ);
        }
      }
    };
    const onWindowBlur = () => releaseAllControlsRef.current(true);
    const onVisChange = () => {
      if (document.hidden) releaseAllControlsRef.current(true);
    };

    window.addEventListener('pointerup', onGlobalPointerEnd);
    window.addEventListener('pointercancel', onGlobalPointerEnd);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerEnd);
      window.removeEventListener('pointercancel', onGlobalPointerEnd);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [aimPreviewRef, onBlockHoldChange, onCastAbility, onMoveInput]);

  // Frame-synced movement & keyboard hold-aim updates (zero 40ms polling delay)
  const computeAndSendRef = useRef<() => void>(() => {});
  computeAndSendRef.current = () => {
    if (room.phase !== 'combat' || myActor?.isKO) return;
    let sx = joyVec.current.x;
    let sy = joyVec.current.y;

    const keys = keysPressed.current;
    let kx = 0;
    let ky = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      sx = kx / len;
      sy = ky / len;
    }

    const yaw = cameraYawRef.current;
    const forward = -sy;
    const right = sx;
    const moveX = forward * Math.sin(yaw) + right * -Math.cos(yaw);
    const moveZ = forward * Math.cos(yaw) + right * Math.sin(yaw);
    onMoveInput(moveX, moveZ);

    const ka = kbAimRef.current;
    if (ka && !ka.cancelled) {
      const coords = computeKeyboardAimCoords(ka.slot);
      if (coords) {
        ka.aimX = coords.aimX;
        ka.aimZ = coords.aimZ;
        if (aimPreviewRef) {
          aimPreviewRef.current = {
            active: true,
            cancelled: false,
            aimKind: coords.ab.aimKind ?? 'point',
            originX: coords.actor.x,
            originY: coords.actor.y,
            originZ: coords.actor.z,
            aimX: coords.aimX,
            aimZ: coords.aimZ,
            radius: coords.ab.aimRadius ?? 3.0,
            range: coords.aimRange,
            colorHex: resolveSkinVfxPalette(coords.actor.fighterId, coords.actor.skinId).additiveHex,
          };
        }
        if (
          ka.slot === 5 &&
          coords.actor.actionState === 'ultimate' &&
          coords.actor.abilitySlot === 5 &&
          onAimUpdateRef.current
        ) {
          onAimUpdateRef.current(coords.aimX, coords.aimZ);
        }
      }
    }

    const kia = kbItemAimRef.current;
    if (kia && !kia.cancelled) {
      const spec = TACTICAL_ITEMS_BY_KIND[kia.kind];
      const coords = computeItemAimCoords(spec?.range ?? 11.5);
      if (coords) {
        kia.aimX = coords.aimX;
        kia.aimZ = coords.aimZ;
        if (aimPreviewRef) {
          aimPreviewRef.current = {
            active: true,
            cancelled: false,
            aimKind: 'arc',
            originX: coords.actor.x,
            originY: coords.actor.y,
            originZ: coords.actor.z,
            aimX: coords.aimX,
            aimZ: coords.aimZ,
            radius: spec?.radius ?? 4.8,
            range: spec?.range ?? 11.5,
            colorHex: spec?.colorHex ?? 0xf97316,
          };
        }
      }
    }
  };

  useEffect(() => {
    if (room.phase !== 'combat' || myActor?.isKO) return;
    let rafId = 0;
    let wasActiveInput = false;
    const step = () => {
      if (!document.hidden) {
        const hasActiveMoveOrAim =
          joyPointerId.current !== null ||
          keysPressed.current.size > 0 ||
          Boolean(kbAimRef.current && !kbAimRef.current.cancelled) ||
          Boolean(kbItemAimRef.current && !kbItemAimRef.current.cancelled);
        if (hasActiveMoveOrAim) {
          wasActiveInput = true;
          computeAndSendRef.current();
        } else if (wasActiveInput) {
          wasActiveInput = false;
          computeAndSendRef.current();
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [room.phase, myActor?.isKO]);

  const triggerM1 = (shiftHeld = false) => {
    if (!myActor || myActor.isKO) return;
    if (clashInvolvesMe && activeClash && !myClashChoice) {
      onClashPick(activeClash.id, 'strike');
      return;
    }
    const cw = cursorWorldRef?.current;
    if (cw && cw.active) {
      onCastAbility(0, shiftHeld, { aimX: cw.x, aimZ: cw.z });
      return;
    }
    onCastAbility(0, shiftHeld);
  };

  const triggerM1Ref = useRef(triggerM1);
  triggerM1Ref.current = triggerM1;

  // Keyboard shortcuts (WASD move, Space Jump, E Tactical Item, R JM Sky Flight / Awakened Skill 4, Q Dash, V Domain, M1/J Attack, F Guard, G Grab, 1/2/3 Skills+Ult, 4 Awakened Skill 4, O Secret)
  useEffect(() => {
    const startKeyboardAimOrCast = (slot: AbilitySlot, code: string) => {
      const actor = myActorRef.current;
      if (!actor || actor.isKO) return;
      if (slot >= 2 && domainClashInvolvesMeRef.current) {
        soundEngine.play('lockedError');
        return;
      }
      const isStage2 = slot === 3 && actor.stage2Slot === 3 && (actor.stage2Timer ?? 0) > 0;
      const isKhenCloneSwap =
        slot === 7 && actor.fighterId === 'khen' && Boolean(actor.ascendedCloneAlive);
      const ab = getAbilitySpec(actor.fighterId, slot, actor.awakened);
      const supportsAim =
        !isStage2 && !isKhenCloneSwap && Boolean(ab.aimKind && ab.aimKind !== 'none');
      if (!supportsAim) {
        const cw = cursorWorldRef?.current;
        if (cw && cw.active) {
          onCastAbilityRef.current(slot, false, { aimX: cw.x, aimZ: cw.z });
        } else {
          onCastAbilityRef.current(slot);
        }
        return;
      }

      if (kbAimRef.current?.timer) clearTimeout(kbAimRef.current.timer);
      const init = computeKeyboardAimCoords(slot);
      const initAimX = init?.aimX ?? actor.x + Math.sin(actor.rotY) * (ab.aimRange ?? 8.0);
      const initAimZ = init?.aimZ ?? actor.z + Math.cos(actor.rotY) * (ab.aimRange ?? 8.0);

      // Immediately project the circular Skill Range Indicator + cursor aim reticle on press (zero delay)
      if (aimPreviewRef && init) {
        aimPreviewRef.current = {
          active: true,
          cancelled: false,
          aimKind: init.ab.aimKind ?? 'point',
          originX: init.actor.x,
          originY: init.actor.y,
          originZ: init.actor.z,
          aimX: initAimX,
          aimZ: initAimZ,
          radius: init.ab.aimRadius ?? 3.0,
          range: init.aimRange,
          colorHex: resolveSkinVfxPalette(init.actor.fighterId, init.actor.skinId).additiveHex,
        };
      }

      const timer = setTimeout(() => {
        const cur = kbAimRef.current;
        if (!cur || cur.code !== code || cur.cancelled) return;
        cur.holdMode = true;
        const fresh = computeKeyboardAimCoords(slot);
        if (fresh) {
          cur.aimX = fresh.aimX;
          cur.aimZ = fresh.aimZ;
        }
      }, SKILL_HOLD_TIME_MS);

      kbAimRef.current = {
        slot,
        code,
        holdMode: false,
        cancelled: false,
        aimX: initAimX,
        aimZ: initAimZ,
        timer,
      };
    };

    const releaseKeyboardAim = (code: string) => {
      const cur = kbAimRef.current;
      if (!cur || cur.code !== code) return;
      if (cur.timer) clearTimeout(cur.timer);
      const slot = cur.slot;
      const holdMode = cur.holdMode;
      const cancelled = cur.cancelled;
      const fresh = computeKeyboardAimCoords(slot);
      const aimX = fresh?.aimX ?? cur.aimX;
      const aimZ = fresh?.aimZ ?? cur.aimZ;
      kbAimRef.current = null;
      if (aimPreviewRef) {
        aimPreviewRef.current.active = false;
        aimPreviewRef.current.cancelled = false;
      }
      if (cancelled) return;
      const hasCursor = Boolean(cursorWorldRef?.current?.active);
      if (holdMode || hasCursor) {
        onCastAbilityRef.current(slot, false, {
          aimX,
          aimZ,
          isHoldVariant: holdMode,
        });
      } else {
        onCastAbilityRef.current(slot, false);
      }
    };

    const closeEmoteWheel = () => {
      if (emoteWheelOpenRef.current) {
        emoteWheelOpenRef.current = false;
        setEmoteWheelOpen(false);
        setHoveredEmoteSlice(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;
      if (e.repeat) return;
      keysPressed.current.add(e.code);
      if (room.phase !== 'combat') return;

      if (e.code === 'KeyT') {
        e.preventDefault();
        const actor = myActorRef.current;
        if (
          !actor ||
          actor.isKO ||
          snapshotRef.current?.awakeningPhase === 'CUTSCENE'
        ) {
          return;
        }
        soundEngine.unlock();
        soundEngine.play('uiClick');
        emoteWheelModeRef.current = 'hold';
        setEmoteWheelMode('hold');
        setHoveredEmoteSlice(null);
        hoveredEmoteSliceRef.current = null;
        emoteWheelOpenRef.current = true;
        setEmoteWheelOpen(true);
        return;
      }

      if (
        emoteWheelOpenRef.current &&
        (e.code === 'Digit1' ||
          e.code === 'Digit2' ||
          e.code === 'Digit3' ||
          e.code === 'Digit4' ||
          e.code === 'Digit5' ||
          e.code === 'Digit6')
      ) {
        e.preventDefault();
        const idx = Number(e.code.replace('Digit', '')) - 1;
        const chosen = equippedEmotesRef.current[idx];
        closeEmoteWheel();
        if (chosen) {
          soundEngine.unlock();
          onEmoteRef.current?.(chosen);
        }
        return;
      }

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        closeEmoteWheel();
        computeAndSendRef.current();
      }

      if (clashInvolvesMe && activeClash && !myClashChoice) {
        closeEmoteWheel();
        if (e.code === 'KeyJ') {
          onClashPick(activeClash.id, 'strike');
          return;
        }
        if (e.code === 'KeyG') {
          onClashPick(activeClash.id, 'grab');
          return;
        }
        if (e.code === 'KeyF') {
          onClashPick(activeClash.id, 'parry');
          return;
        }
      }

      if (e.code === 'Escape') {
        closeEmoteWheel();
        cancelActiveAim();
      } else if (e.code === 'KeyV') {
        e.preventDefault();
        closeEmoteWheel();
        if (isGunHavocRef.current) return;
        const dc = snapshotRef.current?.activeDomainClash;
        if (!dc || (dc.p1Id !== playerId && dc.p2Id !== playerId)) {
          onDomainActivateRef.current?.();
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        closeEmoteWheel();
        onJump();
      } else if (e.code === 'KeyE') {
        closeEmoteWheel();
        const actor = myActorRef.current;
        if (!actor || actor.isKO || !actor.heldItem) return;
        if ((actor.itemCooldown ?? 0) > 0.05) {
          soundEngine.play('lockedError');
          return;
        }
        const spec = TACTICAL_ITEMS_BY_KIND[actor.heldItem];
        if (!spec) return;
        if (spec.category === 'buff') {
          onUseItemRef.current?.();
          return;
        }
        const coords = computeItemAimCoords(spec.range ?? 11.5);
        const aimX = coords?.aimX ?? actor.x + Math.sin(actor.rotY) * 8.0;
        const aimZ = coords?.aimZ ?? actor.z + Math.cos(actor.rotY) * 8.0;
        kbItemAimRef.current = {
          kind: actor.heldItem,
          cancelled: false,
          aimX,
          aimZ,
        };
        if (aimPreviewRef) {
          aimPreviewRef.current = {
            active: true,
            cancelled: false,
            aimKind: 'arc',
            originX: actor.x,
            originY: actor.y,
            originZ: actor.z,
            aimX,
            aimZ,
            radius: spec.radius ?? 4.8,
            range: spec.range ?? 11.5,
            colorHex: spec.colorHex,
          };
        }
      } else if (e.code === 'KeyR') {
        closeEmoteWheel();
        if (isGunHavocRef.current) return;
        if (myActorRef.current?.fighterId === 'jm') {
          onToggleFlight();
        } else if (myActorRef.current?.awakened) {
          startKeyboardAimOrCast(6, e.code);
        }
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        closeEmoteWheel();
        // Keep any held skill aim active so players can Dash mid-aim!
        onDash();
      } else if (e.code === 'KeyJ') {
        closeEmoteWheel();
        triggerM1Ref.current(e.shiftKey);
      } else if (e.code === 'KeyG') {
        closeEmoteWheel();
        if (snapshotRef.current?.activeHeadlock) {
          const hl = snapshotRef.current.activeHeadlock;
          if (hl.grabberId === playerId || hl.victimId === playerId) {
            soundEngine.unlock();
            soundEngine.play('grabMash');
            setMashPulseKey((k) => k + 1);
          }
        }
        onGrab();
      } else if (e.code === 'KeyF') {
        closeEmoteWheel();
        onBlockHoldChange(true);
        onCastAbilityRef.current(1);
      } else if (e.code === 'Digit1') {
        if (isGunHavocRef.current) return;
        startKeyboardAimOrCast(2, e.code);
      } else if (e.code === 'Digit2') {
        if (isGunHavocRef.current) return;
        startKeyboardAimOrCast(3, e.code);
      } else if (e.code === 'Digit3') {
        if (isGunHavocRef.current) return;
        startKeyboardAimOrCast(4, e.code);
      } else if (e.code === 'Digit4') {
        if (isGunHavocRef.current) return;
        if (myActorRef.current?.awakened) {
          startKeyboardAimOrCast(6, e.code);
        } else if (showSecretSolarRef.current) {
          startKeyboardAimOrCast(5, e.code);
        }
      } else if (e.code === 'KeyO' && showSecretSolarRef.current) {
        if (isGunHavocRef.current) return;
        closeEmoteWheel();
        startKeyboardAimOrCast(5, e.code);
      } else if (e.code === 'Digit5' && showAscendedAbilityRef.current) {
        if (isGunHavocRef.current) return;
        startKeyboardAimOrCast(7, e.code);
      }
    };
    const onPointerMoveWheel = (e: PointerEvent) => {
      if (!emoteWheelOpenRef.current) return;
      const dx = e.clientX - window.innerWidth / 2;
      const dy = e.clientY - window.innerHeight / 2;
      const slice = resolveEmoteWheelSlice(dx, dy, MAX_EQUIPPED_EMOTES);
      if (slice !== hoveredEmoteSliceRef.current) {
        hoveredEmoteSliceRef.current = slice;
        setHoveredEmoteSlice(slice);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.current.delete(e.code);
      if (e.code === 'KeyT') {
        if (emoteWheelOpenRef.current && emoteWheelModeRef.current === 'hold') {
          const slice = hoveredEmoteSliceRef.current;
          closeEmoteWheel();
          if (slice !== null) {
            const chosen = equippedEmotesRef.current[slice];
            if (chosen) {
              soundEngine.unlock();
              onEmoteRef.current?.(chosen);
            }
          }
        }
        return;
      }
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        computeAndSendRef.current();
      }
      if (e.code === 'KeyF') {
        onBlockHoldChange(false);
      }
      if (e.code === 'KeyE' && kbItemAimRef.current) {
        const kia = kbItemAimRef.current;
        kbItemAimRef.current = null;
        if (aimPreviewRef) {
          aimPreviewRef.current.active = false;
          aimPreviewRef.current.cancelled = false;
        }
        if (!kia.cancelled) {
          const spec = TACTICAL_ITEMS_BY_KIND[kia.kind];
          const fresh = computeItemAimCoords(spec?.range ?? 11.5);
          onUseItemRef.current?.(fresh?.aimX ?? kia.aimX, fresh?.aimZ ?? kia.aimZ);
        }
      }
      if (
        !isGunHavocRef.current &&
        (e.code === 'Digit1' ||
          e.code === 'Digit2' ||
          e.code === 'Digit3' ||
          e.code === 'Digit5' ||
          e.code === 'KeyO' ||
          e.code === 'Digit4' ||
          (e.code === 'KeyR' && myActorRef.current?.fighterId !== 'jm'))
      ) {
        releaseKeyboardAim(e.code);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onPointerMoveWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMoveWheel);
    };
  }, [
    room.phase,
    clashInvolvesMe,
    activeClash,
    myClashChoice,
    aimPreviewRef,
    cursorWorldRef,
    onJump,
    onToggleFlight,
    onDash,
    onGrab,
    onClashPick,
    onBlockHoldChange,
  ]);

  const maxJoyRadius = isNarrowPortrait ? 28 : isCompactScreen ? 34 : 46;

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (emoteWheelOpenRef.current) {
      emoteWheelOpenRef.current = false;
      setEmoteWheelOpen(false);
      setHoveredEmoteSlice(null);
    }
    if (joyPointerId.current !== null) return;
    soundEngine.unlock();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer
    }
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoy(e.clientX, e.clientY);
  };

  const updateJoy = (cx: number, cy: number) => {
    const dx = cx - joyCenter.current.x;
    const dy = cy - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxJoyRadius);
    const nx = dist > 0.01 ? (dx / dist) * (clamped / maxJoyRadius) : 0;
    const ny = dist > 0.01 ? (dy / dist) * (clamped / maxJoyRadius) : 0;
    joyVec.current = { x: nx, y: ny };
    setJoyKnobTransform(nx * maxJoyRadius, ny * maxJoyRadius);
    computeAndSendRef.current();
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    joyVec.current = { x: 0, y: 0 };
    setJoyKnobTransform(0, 0);
    onMoveInput(0, 0);
  };

  // Hold-Drag vs Tap aiming helpers for Slots 2, 3, 4, 6 & Secret Slot 5
  const lastAimUpdateSentRef = useRef<number>(0);
  const updateAimGestureCoords = (clientX: number, clientY: number) => {
    const g = aimGestureRef.current;
    const actor = myActorRef.current;
    if (!g || !actor) return;
    const ab = getAbilitySpec(actor.fighterId, g.slot, actor.awakened);
    const maxR = 52;
    const dx = clientX - g.cx;
    const dy = clientY - g.cy;
    const dist = Math.hypot(dx, dy);
    g.maxDragDist = Math.max(g.maxDragDist, dist);

    const clampedDist = Math.min(dist, maxR);
    const kx = dist > 0.1 ? (dx / dist) * clampedDist : 0;
    const ky = dist > 0.1 ? (dy / dist) * clampedDist : 0;
    if (aimKnobRef.current) {
      aimKnobRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    }

    const nowCancelled = g.maxDragDist >= 28 && dist < 12;
    if (nowCancelled !== g.cancelled) {
      g.cancelled = nowCancelled;
      setAimOverlay((prev) => (prev ? { ...prev, cancelled: nowCancelled } : prev));
    }

    const aimRange = ab.aimRange ?? 8.5;
    if (dist >= 15) {
      const mag = Math.min(1, dist / maxR);
      const nx = dx / dist;
      const ny = dy / dist;
      const yaw = cameraYawRef.current;
      const forward = -ny;
      const right = nx;
      const wx = forward * Math.sin(yaw) + right * -Math.cos(yaw);
      const wz = forward * Math.cos(yaw) + right * Math.sin(yaw);
      const reach = ab.aimKind === 'point' ? aimRange * mag : aimRange;
      g.aimX = actor.x + wx * reach;
      g.aimZ = actor.z + wz * reach;
    } else {
      const defaultDist = ab.aimKind === 'point' ? 3.2 : aimRange;
      g.aimX = actor.x + Math.sin(actor.rotY) * defaultDist;
      g.aimZ = actor.z + Math.cos(actor.rotY) * defaultDist;
    }

    if (
      g.slot === 5 &&
      actor.actionState === 'ultimate' &&
      actor.abilitySlot === 5 &&
      onAimUpdate &&
      performance.now() - lastAimUpdateSentRef.current >= 45
    ) {
      lastAimUpdateSentRef.current = performance.now();
      onAimUpdate(g.aimX, g.aimZ);
    }

    if (aimPreviewRef) {
      aimPreviewRef.current = {
        active: g.holdMode,
        cancelled: g.cancelled,
        aimKind: ab.aimKind ?? 'point',
        originX: actor.x,
        originY: actor.y,
        originZ: actor.z,
        aimX: g.aimX,
        aimZ: g.aimZ,
        radius: ab.aimRadius ?? 3.0,
        range: aimRange,
        colorHex: resolveSkinVfxPalette(actor.fighterId, actor.skinId).additiveHex,
      };
    }
  };

  const handleAbilityPointerDown = (slot: AbilitySlot, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlock();
    if (slot >= 2 && domainClashInvolvesMe) {
      soundEngine.play('lockedError');
      return;
    }
    const actor = myActorRef.current;
    const isStage2 = slot === 3 && actor?.stage2Slot === 3 && (actor?.stage2Timer ?? 0) > 0;
    const isKhenCloneSwap =
      slot === 7 && actor?.fighterId === 'khen' && Boolean(actor?.ascendedCloneAlive);
    const ab = actor ? getAbilitySpec(actor.fighterId, slot, actor.awakened) : null;
    const supportsAim =
      !isStage2 &&
      !isKhenCloneSwap &&
      (slot === 2 || slot === 3 || slot === 4 || slot === 5 || slot === 6 || slot === 7) &&
      ab?.aimKind &&
      ab.aimKind !== 'none';

    if (!supportsAim || !actor) {
      onCastAbility(slot);
      return;
    }

    if (aimGestureRef.current?.timer) {
      clearTimeout(aimGestureRef.current.timer);
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const defaultDist = ab.aimKind === 'point' ? 3.2 : ab.aimRange ?? 9.0;
    const initAimX = actor.x + Math.sin(actor.rotY) * defaultDist;
    const initAimZ = actor.z + Math.cos(actor.rotY) * defaultDist;

    const enterHold = () => {
      const g = aimGestureRef.current;
      if (!g || g.holdMode) return;
      g.holdMode = true;
      setAimOverlay({
        slot,
        label: ab.holdAimLabel ?? ab.name,
        cancelled: g.cancelled,
        cx,
        cy,
      });
      if (aimPreviewRef) {
        aimPreviewRef.current = {
          active: true,
          cancelled: g.cancelled,
          aimKind: ab.aimKind ?? 'point',
          originX: actor.x,
          originY: actor.y,
          originZ: actor.z,
          aimX: g.aimX,
          aimZ: g.aimZ,
          radius: ab.aimRadius ?? 3.0,
          range: ab.aimRange ?? 8.5,
          colorHex: resolveSkinVfxPalette(actor.fighterId, actor.skinId).additiveHex,
        };
      }
    };

    const timer = setTimeout(enterHold, SKILL_HOLD_TIME_MS);
    aimGestureRef.current = {
      slot,
      pointerId: e.pointerId,
      cx,
      cy,
      downAt: performance.now(),
      holdMode: false,
      maxDragDist: 0,
      cancelled: false,
      aimX: initAimX,
      aimZ: initAimZ,
      timer,
    };
  };

  const handleAbilityPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = aimGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - g.cx, e.clientY - g.cy);
    const elapsed = performance.now() - g.downAt;
    if (!g.holdMode && shouldEnterDragAim(dist, elapsed)) {
      if (g.timer) {
        clearTimeout(g.timer);
        g.timer = null;
      }
      g.holdMode = true;
      const actor = myActorRef.current;
      const ab = actor ? getAbilitySpec(actor.fighterId, g.slot, actor.awakened) : null;
      setAimOverlay({
        slot: g.slot,
        label: ab?.holdAimLabel ?? ab?.name ?? 'Aim',
        cancelled: g.cancelled,
        cx: g.cx,
        cy: g.cy,
      });
    }
    updateAimGestureCoords(e.clientX, e.clientY);
  };

  const handleAbilityPointerUp = (e: React.PointerEvent<HTMLButtonElement>, isCancel = false) => {
    const g = aimGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.timer) {
      clearTimeout(g.timer);
      g.timer = null;
    }
    aimGestureRef.current = null;
    setAimOverlay(null);
    if (aimPreviewRef) {
      aimPreviewRef.current.active = false;
    }
    if (isCancel || g.cancelled) return;
    if (g.holdMode) {
      onCastAbility(g.slot, false, {
        aimX: g.aimX,
        aimZ: g.aimZ,
        isHoldVariant: true,
      });
    } else {
      onCastAbility(g.slot, false);
    }
  };

  const handleItemPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlock();
    const actor = myActorRef.current;
    if (!actor || actor.isKO || !actor.heldItem || (actor.itemCooldown ?? 0) > 0.05) {
      soundEngine.play('lockedError');
      return;
    }
    const spec = TACTICAL_ITEMS_BY_KIND[actor.heldItem];
    if (!spec) return;
    if (spec.category === 'buff') {
      onUseItemRef.current?.();
      return;
    }

    if (itemGestureRef.current?.timer) clearTimeout(itemGestureRef.current.timer);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const coords = computeItemAimCoords(spec.range ?? 11.5);
    const initAimX = coords?.aimX ?? actor.x + Math.sin(actor.rotY) * 8.0;
    const initAimZ = coords?.aimZ ?? actor.z + Math.cos(actor.rotY) * 8.0;

    const enterHold = () => {
      const g = itemGestureRef.current;
      if (!g || g.holdMode) return;
      g.holdMode = true;
      setAimOverlay({
        slot: 0,
        label: spec.shortLabel,
        cancelled: g.cancelled,
        cx,
        cy,
      });
      if (aimPreviewRef) {
        aimPreviewRef.current = {
          active: true,
          cancelled: g.cancelled,
          aimKind: 'arc',
          originX: actor.x,
          originY: actor.y,
          originZ: actor.z,
          aimX: g.aimX,
          aimZ: g.aimZ,
          radius: spec.radius ?? 4.8,
          range: spec.range ?? 11.5,
          colorHex: spec.colorHex,
        };
      }
    };

    const timer = setTimeout(enterHold, SKILL_HOLD_TIME_MS);
    itemGestureRef.current = {
      kind: actor.heldItem,
      pointerId: e.pointerId,
      cx,
      cy,
      downAt: performance.now(),
      holdMode: false,
      maxDragDist: 0,
      cancelled: false,
      aimX: initAimX,
      aimZ: initAimZ,
      timer,
    };
  };

  const handleItemPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = itemGestureRef.current;
    const actor = myActorRef.current;
    if (!g || g.pointerId !== e.pointerId || !actor) return;
    const spec = TACTICAL_ITEMS_BY_KIND[g.kind];
    const maxR = 52;
    const dx = e.clientX - g.cx;
    const dy = e.clientY - g.cy;
    const dist = Math.hypot(dx, dy);
    const elapsed = performance.now() - g.downAt;
    g.maxDragDist = Math.max(g.maxDragDist, dist);

    if (!g.holdMode && shouldEnterDragAim(dist, elapsed)) {
      if (g.timer) {
        clearTimeout(g.timer);
        g.timer = null;
      }
      g.holdMode = true;
      setAimOverlay({
        slot: 0,
        label: spec?.shortLabel ?? 'THROW',
        cancelled: g.cancelled,
        cx: g.cx,
        cy: g.cy,
      });
    }

    const clampedDist = Math.min(dist, maxR);
    const kx = dist > 0.1 ? (dx / dist) * clampedDist : 0;
    const ky = dist > 0.1 ? (dy / dist) * clampedDist : 0;
    if (aimKnobRef.current) {
      aimKnobRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
    }
    const nowCancelled = g.maxDragDist >= 28 && dist < 12;
    if (nowCancelled !== g.cancelled) {
      g.cancelled = nowCancelled;
      setAimOverlay((prev) => (prev ? { ...prev, cancelled: nowCancelled } : prev));
    }

    const aimRange = spec?.range ?? 11.5;
    if (dist >= 15) {
      const mag = Math.min(1, dist / maxR);
      const nx = dx / dist;
      const ny = dy / dist;
      const yaw = cameraYawRef.current;
      const forward = -ny;
      const right = nx;
      const wx = forward * Math.sin(yaw) + right * -Math.cos(yaw);
      const wz = forward * Math.cos(yaw) + right * Math.sin(yaw);
      const reach = Math.max(2.0, aimRange * mag);
      g.aimX = actor.x + wx * reach;
      g.aimZ = actor.z + wz * reach;
    }

    if (aimPreviewRef) {
      aimPreviewRef.current = {
        active: g.holdMode,
        cancelled: g.cancelled,
        aimKind: 'arc',
        originX: actor.x,
        originY: actor.y,
        originZ: actor.z,
        aimX: g.aimX,
        aimZ: g.aimZ,
        radius: spec?.radius ?? 4.8,
        range: aimRange,
        colorHex: spec?.colorHex ?? 0xf97316,
      };
    }
  };

  const handleItemPointerUp = (e: React.PointerEvent<HTMLButtonElement>, isCancel = false) => {
    const g = itemGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.timer) {
      clearTimeout(g.timer);
      g.timer = null;
    }
    itemGestureRef.current = null;
    setAimOverlay(null);
    if (aimPreviewRef) aimPreviewRef.current.active = false;
    if (isCancel || g.cancelled) return;
    onUseItemRef.current?.(g.aimX, g.aimZ);
  };

  const actors = snapshot?.actors ?? [];
  const otherActors = actors.filter((a) => a.playerId !== playerId);
  const visibleOtherActors = otherActors.filter((a) =>
    shouldViewerSeeActor(a, myActor ?? undefined, snapshot?.gameMode ?? 'classic')
  );
  const winnerActor = room.winnerId ? actors.find((a) => a.playerId === room.winnerId) : null;

  const myHpPct = myActor ? Math.max(0, Math.min(100, (myActor.hp / myActor.maxHp) * 100)) : 100;
  const myMpPct = myActor ? Math.max(0, Math.min(100, (myActor.mana / myActor.maxMana) * 100)) : 100;
  const myStamPct = myActor ? Math.max(0, Math.min(100, (myActor.stamina / myActor.maxStamina) * 100)) : 100;
  const myStagPct = myActor ? Math.max(0, Math.min(100, myActor.stagger)) : 0;
  const passiveInfo = myActor ? getPassiveSummary(myActor, isGunHavoc) : null;
  const battleEvent = snapshot?.battleEvent ?? null;

  const isFourHitCombo =
    myActor?.fighterId === 'jm' || myActor?.fighterId === 'prime' || myActor?.fighterId === 'khen';
  const m1NextStep = myActor
    ? isFourHitCombo
      ? ((myActor.comboStep % 4) + 1) as 1 | 2 | 3 | 4
      : 1
    : 1;
  const m1ActiveName = isGunHavoc
    ? myGunSpec.shortLabel
    : myActor?.fighterId === 'jm' && myActor.isFlying
    ? 'BOLT'
    : mySpec.m1Combo.stepNames[(m1NextStep - 1) % mySpec.m1Combo.stepNames.length].split(' ')[0];
  const m1SubLabel = isGunHavoc
    ? myGunSpec.isMelee
      ? 'MELEE · SLASH'
      : `${myActor?.gunAmmo ?? 0}/${myGunSpec.maxAmmo} AMMO`
    : myActor?.fighterId === 'jm' && myActor.isFlying
    ? 'AIR BOLT · SWIPE'
    : myActor?.fighterId === 'marjohn'
    ? 'TORNADO · SWIPE'
    : myActor?.fighterId === 'damen'
    ? '0.8s · SWIPE'
    : m1NextStep === 4
    ? 'FINISHER 4/4'
    : `HIT ${m1NextStep}/4`;

  const comboHits = myActor?.comboCount ?? 0;
  const comboMultiplier = 1 + Math.min(1.5, comboHits * 0.1);
  const comboTimeLeft = myActor?.comboResetRemaining ?? 0;
  const comboTimerPct = comboHits > 0 ? Math.max(0, Math.min(100, (comboTimeLeft / 2.0) * 100)) : 0;
  const isFrenzyMode = Boolean(myActor?.frenzyInside || myActor?.primeDomainBuff);
  const roundWinnerActor = room.roundWinnerId
    ? actors.find((a) => a.playerId === room.roundWinnerId) ?? null
    : null;
  const roundWinnerPlayer = room.roundWinnerId
    ? room.players.find((p) => p.playerId === room.roundWinnerId) ?? null
    : null;
  const roundStandings = (() => {
    const arenaContenders = actors.filter((a) => !a.isDummy && !a.isNpcBoss);
    if (arenaContenders.length > 0) {
      return [...arenaContenders]
        .sort((a, b) => b.wins - a.wins || b.kills - a.kills || b.damageDealt - a.damageDealt)
        .map((a) => ({
          id: a.playerId,
          name: a.name,
          fighterId: a.fighterId,
          wins: a.wins,
          kills: a.kills,
        }));
    }
    return [...room.players]
      .sort((a, b) => b.wins - a.wins)
      .map((p) => ({
        id: p.playerId,
        name: p.name,
        fighterId: p.fighterId,
        wins: p.wins,
        kills: 0,
      }));
  })();
  const podiumStandings = computePodiumStandings(actors, room.winnerId);
  const matchTime = snapshot?.matchTime ?? 0;
  const stormActive = Boolean(snapshot?.stormActive);
  const stormRadius = snapshot?.stormRadius ?? MAP_BY_ID[room.mapId].arenaRadius;
  const stormCenterX = snapshot?.stormCenterX ?? 0;
  const stormCenterZ = snapshot?.stormCenterZ ?? 0;
  const outsideStorm = Boolean(
    stormActive &&
      myActor &&
      !myActor.isKO &&
      Math.hypot(myActor.x - stormCenterX, myActor.z - stormCenterZ) > stormRadius
  );
  const ringInSec = Math.max(0, Math.ceil((isGunHavoc ? 150 : 60) - matchTime));
  const ringCountdownLabel = `${Math.floor(ringInSec / 60)}:${String(ringInSec % 60).padStart(2, '0')}`;
  const nonDummyCount = actors.filter((a) => !a.isDummy).length;
  const initialActors = snapshot?.initialActorCount ?? nonDummyCount;
  const orbCountdownSec = snapshot
    ? computeAwakeningOrbCountdownSec({
        isTrainingMode: room.isTrainingMode,
        phase: snapshot.awakeningPhase,
        initialActorCount: initialActors,
        matchTime,
        awakeningCountdown: snapshot.awakeningCountdown,
      })
    : null;
  const activeOrbsMinRemaining =
    snapshot?.awakeningPhase === 'ORBS_ACTIVE'
      ? (snapshot.awakeningOrbs ?? [])
          .filter((o) => o.active && typeof o.remaining === 'number')
          .reduce((min, o) => Math.min(min, o.remaining ?? 20), Infinity)
      : Infinity;
  const orbCountdownLabel =
    orbCountdownSec !== null
      ? initialActors > 2
        ? `${Math.max(0, orbCountdownSec).toFixed(1)}s`
        : `${Math.floor(orbCountdownSec / 60)}:${String(Math.floor(orbCountdownSec) % 60).padStart(2, '0')}`
      : null;
  const isCutsceneActive = room.phase === 'combat' && snapshot?.awakeningPhase === 'CUTSCENE';
  const hasCustomHud = Boolean(hudLayout?.customized);
  const getCustomStyle = (id: HudControlId, baseZ = 26): React.CSSProperties | undefined => {
    if (!hasCustomHud) return undefined;
    const t = resolveHudControlTransform(hudLayout, id);
    return {
      position: 'fixed',
      left: `${t.xPct}%`,
      top: `${t.yPct}%`,
      right: 'auto',
      bottom: 'auto',
      transform: `translate(-50%, -50%) scale(${(t.scale * hudScale).toFixed(3)})`,
      opacity: t.opacity,
      zIndex: baseZ,
    };
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed inset-0 w-full h-full z-10 pointer-events-none select-none overflow-hidden flex-col justify-between ${
        isNarrowPortrait || isCompactScreen ? 'p-1' : 'p-1.5 sm:p-3'
      } safe-area-pad ${
        isCutsceneActive ? 'hidden' : 'flex'
      }`}
    >
      {/* Customized Floating Arena Minimap (moved outside top-left flex container so fixed 1:1 coords match HudCustomizerModal) */}
      {hasCustomHud && snapshot && (
        <div
          data-testid="custom-minimap-wrapper"
          className="pointer-events-auto"
          style={getCustomStyle('minimap', 27)}
        >
          <ArenaMinimap
            mapId={room.mapId}
            gameMode={snapshot.gameMode}
            playerId={playerId}
            targetId={targetId}
            actors={snapshot.actors}
            obstacles={snapshot.obstacles}
            pickups={snapshot.pickups}
            awakeningOrbs={snapshot.awakeningOrbs ?? []}
            supplyChests={snapshot.supplyChests ?? []}
            gunDrops={snapshot.gunDrops ?? []}
            kothZone={snapshot.kothZone ?? null}
            activeDomain={activeDomain}
            castingDomain={castingDomain}
            stormActive={stormActive}
            stormRadius={stormRadius}
            stormCenterX={stormCenterX}
            stormCenterZ={stormCenterZ}
            compact={isNarrowPortrait || isCompactScreen}
          />
        </div>
      )}

      {/* AWAKENED SUBTLE SCREEN-EDGE AURA VIGNETTE */}
      {myActor?.awakened && !myActor.isKO && (
        <div
          data-testid="awakened-vignette"
          aria-hidden="true"
          className="fixed inset-0 z-15 pointer-events-none animate-awakening-vignette"
          style={{
            boxShadow: `inset 0 0 72px 10px ${resolveSkinVfxPalette(myActor.fighterId, myActor.skinId).primaryCss}55`,
          }}
        />
      )}

      {/* AWAKENING EVENT BANNER (ORBS APPEARED / PLAYER AWAKENED) */}
      {snapshot?.awakeningBanner && snapshot.awakeningBanner.remaining > 0 && (
        <div
          key={snapshot.awakeningBanner.id}
          data-testid="awakening-banner"
          className="fixed top-20 sm:top-24 left-1/2 z-40 pointer-events-none animate-awakening-banner max-w-[92vw]"
        >
          <div
            className="rounded-2xl bg-slate-950/92 border-2 px-5 py-2.5 text-center shadow-[0_0_32px_rgba(250,204,21,0.5)]"
            style={{
              borderColor: `#${snapshot.awakeningBanner.colorHex.toString(16).padStart(6, '0')}`,
            }}
          >
            <div className="font-manga text-xl sm:text-3xl tracking-wider text-amber-300 leading-none">
              {snapshot.awakeningBanner.text}
            </div>
            {snapshot.awakeningBanner.subtext && (
              <div className="text-[10px] sm:text-xs font-display font-bold uppercase tracking-widest text-sky-200 mt-1">
                {snapshot.awakeningBanner.subtext}
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDGE-OF-SCREEN AWAKENING ORB DIRECTIONAL ARROW INDICATORS */}
      {room.phase === 'combat' &&
        !isGunHavoc &&
        snapshot?.awakeningPhase !== 'CUTSCENE' &&
        orbIndicators.map((ind) =>
          ind.onScreen ? null : (
            <div
              key={ind.id}
              data-testid="orb-edge-indicator"
              className="fixed z-25 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center gap-1 rounded-full bg-slate-950/90 border-2 border-cyan-400 px-2 py-1 shadow-[0_0_16px_rgba(56,189,248,0.7)]"
              style={{ left: `${ind.xPct}%`, top: `${ind.yPct}%` }}
            >
              <span
                className="inline-block text-amber-300 text-xs font-black leading-none"
                style={{ transform: `rotate(${ind.angleDeg}deg)` }}
              >
                ➤
              </span>
              <span className="font-display font-bold text-[9px] text-cyan-200 uppercase whitespace-nowrap">
                ORB {ind.distMeters}m
              </span>
            </div>
          )
        )}

      {/* FLASHBANG WHITEOUT OVERLAY */}
      {(myActor?.flashBlindTimer ?? 0) > 0.05 && (
        <div
          data-testid="flashbang-overlay"
          aria-hidden="true"
          className="fixed inset-0 z-35 pointer-events-none bg-white transition-opacity duration-100"
          style={{
            opacity: Math.min(0.94, Math.max(0.15, ((myActor?.flashBlindTimer ?? 0) / 2.2) * 0.94)),
          }}
        />
      )}

      {/* STORM ZONE OUTSIDE-RING RED EDGE WARNING */}
      {outsideStorm && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20 pointer-events-none animate-storm-edge"
          style={{
            boxShadow: 'inset 0 0 72px 18px rgba(244, 63, 94, 0.72)',
            background: 'radial-gradient(circle, transparent 58%, rgba(225, 29, 72, 0.34) 100%)',
          }}
        />
      )}

      {/* DIRECTIONAL HIT-FLASH VIGNETTE */}
      {hitFlash && (
        <div
          key={hitFlash.id}
          className="fixed inset-0 z-20 pointer-events-none animate-hit-flash"
          style={{
            background:
              hitFlash.direction === 'left'
                ? 'linear-gradient(90deg, rgba(244,63,94,0.68) 0%, transparent 32%)'
                : hitFlash.direction === 'right'
                ? 'linear-gradient(270deg, rgba(244,63,94,0.68) 0%, transparent 32%)'
                : hitFlash.direction === 'top'
                ? 'linear-gradient(180deg, rgba(244,63,94,0.62) 0%, transparent 30%)'
                : hitFlash.direction === 'bottom'
                ? 'linear-gradient(0deg, rgba(244,63,94,0.62) 0%, transparent 30%)'
                : 'radial-gradient(circle, transparent 52%, rgba(244,63,94,0.62) 100%)',
          }}
        />
      )}

      {/* COMPACT FLOATING DAMAGE NUMBERS (Light Crisp Pill) */}
      {damagePopups.map((p) => (
        <div
          key={p.id}
          className="fixed z-25 pointer-events-none animate-dmg-float flex flex-col items-center"
          style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
        >
          {p.label && (
            <span
              className="font-display font-bold text-[8px] sm:text-[9px] tracking-wider px-1.5 py-0.2 rounded bg-white/95 border border-slate-300 shadow-sm uppercase whitespace-nowrap"
              style={{ color: p.color === '#facc15' || p.color === '#38bdf8' ? '#0f172a' : p.color }}
            >
              {p.label}
            </span>
          )}
          {p.amount > 0 && (
            <span
              className={`font-display font-bold font-mono-num px-1.5 rounded-md bg-white/90 border border-slate-300 shadow-sm ${
                p.isBig ? 'text-sm sm:text-base text-rose-700' : 'text-xs sm:text-sm text-slate-950'
              }`}
            >
              -{p.amount}
            </span>
          )}
        </div>
      ))}

      {/* MLBB TOP BAR: TOP-LEFT MINIMAP + PLAYER BAR | TOP-RIGHT KOs, COINS, ADMIN & QUICK MENU */}
      <div className="w-full flex items-start justify-between gap-1.5 sm:gap-2 pointer-events-none">
        <div
          className="flex items-start gap-1.5 sm:gap-2 shrink-0 min-w-0 pointer-events-auto origin-top-left"
          style={{ transform: `scale(${Math.min(1, hudScale)})` }}
        >
          {/* Top-Left Live Tactical Minimap (when default HUD) */}
          {!hasCustomHud && snapshot && (
            <ArenaMinimap
              mapId={room.mapId}
              gameMode={snapshot.gameMode}
              playerId={playerId}
              targetId={targetId}
              actors={snapshot.actors}
              obstacles={snapshot.obstacles}
              pickups={snapshot.pickups}
              awakeningOrbs={snapshot.awakeningOrbs ?? []}
              supplyChests={snapshot.supplyChests ?? []}
              gunDrops={snapshot.gunDrops ?? []}
              kothZone={snapshot.kothZone ?? null}
              activeDomain={activeDomain}
              castingDomain={castingDomain}
              stormActive={stormActive}
              stormRadius={stormRadius}
              stormCenterX={stormCenterX}
              stormCenterZ={stormCenterZ}
              compact={isNarrowPortrait || isCompactScreen}
            />
          )}

          {/* Compact Player Vitals Card + Combo Counter */}
          {myActor && (
            <div className="flex flex-col gap-1 shrink-0">
              <div
                key={hpShakeKey}
                className={`rounded-xl bg-white/95 border shadow-xs ${
                  hpShakeKey > 0 ? 'animate-hp-shake' : ''
                } ${
                  myActor.awakened
                    ? 'border-amber-400 ring-2 ring-amber-300/90'
                    : myActor.isOverdrive
                    ? 'border-rose-500 ring-1 ring-rose-400'
                    : myActor.isStunned
                    ? 'border-amber-500 ring-1 ring-amber-400'
                    : 'border-slate-300'
                } ${
                  isNarrowPortrait
                    ? 'w-[114px] px-1.5 py-1'
                    : isCompactScreen
                    ? 'w-[148px] px-2 py-1'
                    : 'w-[216px] sm:w-[244px] px-2.5 py-1.5'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs">
                  <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
                    {cloudUser?.photoURL ? (
                      <img
                        src={cloudUser.photoURL}
                        alt={cloudUser.displayName}
                        referrerPolicy="no-referrer"
                        className={`rounded-md object-cover border border-slate-300 shrink-0 ${
                          isNarrowPortrait ? 'w-4 h-4' : 'w-5 h-5'
                        }`}
                      />
                    ) : (
                      <span
                        className={`rounded-md font-display font-bold text-slate-950 border border-slate-900/15 flex items-center justify-center shrink-0 shadow-xs ${
                          isNarrowPortrait ? 'w-4 h-4 text-[8px]' : 'w-5 h-5 text-[10px]'
                        }`}
                        style={{ backgroundColor: mySpec.color }}
                      >
                        {mySpec.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span
                      className="font-display font-bold tracking-wide truncate"
                      style={{ color: LIGHT_TEXT_BY_FIGHTER[myActor.fighterId] }}
                    >
                      {mySpec.name}
                    </span>
                    {!isNarrowPortrait && !room.isSoloPractice && !room.isTrainingMode && (
                      <span
                        className="flex items-center gap-0.5 shrink-0"
                        title={`Round Wins: ${myActor.wins}/${room.winsToWin}`}
                      >
                        {Array.from({ length: room.winsToWin }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`w-1.5 h-1.5 rounded-xs rotate-45 border ${
                              idx < myActor.wins
                                ? 'bg-amber-500 border-amber-700'
                                : 'bg-slate-200 border-slate-400'
                            }`}
                          />
                        ))}
                      </span>
                    )}
                  </div>
                  <span data-testid="player-hp-text" className="font-mono-num font-bold text-slate-900 shrink-0">
                    {myActor.hp}/{myActor.maxHp}
                  </span>
                </div>

                {/* Mobile: Show at most 1 single high-priority state pill to keep Vitals Card clean */}
                {(myActor.awakened ||
                  myActor.isStunned ||
                  (myActor.silencedTimer ?? 0) > 0.05 ||
                  myActor.parryWindow ||
                  myActor.isFlying ||
                  (myActor.domainGauge ?? 0) >= 100) && (
                  <div className="flex lg:hidden items-center gap-1 mt-0.5">
                    {myActor.awakened ? (
                      <span className="px-1.5 py-0.2 rounded bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 border border-amber-600 font-display font-bold text-[8px] leading-tight shrink-0">
                        ★ AWAKENED
                      </span>
                    ) : myActor.isStunned ? (
                      <span className="px-1 rounded bg-amber-400 text-slate-950 font-bold text-[8px]">STUN</span>
                    ) : (myActor.silencedTimer ?? 0) > 0.05 ? (
                      <span className="px-1 rounded bg-purple-600 text-white font-bold text-[8px]">SILENCED</span>
                    ) : myActor.parryWindow ? (
                      <span className="px-1 rounded bg-amber-400 text-slate-950 font-bold text-[8px]">PARRY</span>
                    ) : (myActor.domainGauge ?? 0) >= 100 ? (
                      <span className="px-1.5 rounded bg-purple-600 text-white font-display font-bold text-[8px]">DOM READY</span>
                    ) : myActor.isFlying ? (
                      <span className="px-1 rounded bg-amber-300 text-slate-950 font-bold text-[8px]">FLY</span>
                    ) : null}
                  </div>
                )}

                {/* Desktop: Full status & buff stack */}
                {(myActor.awakened ||
                  (myActor.silencedTimer ?? 0) > 0.05 ||
                  myActor.isOverdrive ||
                  myActor.isStunned ||
                  (!myActor.isStunned && myActor.whiffTimer > 0) ||
                  myActor.superArmor ||
                  myActor.isFlying ||
                  (myActor.perfectEvadeTimer ?? 0) > 0 ||
                  myActor.parryWindow ||
                  myActor.shieldActive ||
                  myActor.stealthed ||
                  myActor.inSmokeCloud ||
                  myActor.inWater ||
                  myActor.inLava ||
                  myActor.insideBuildingId ||
                  myActor.primeDomainBuff ||
                  myActor.jmDashActive ||
                  (myActor.strengthBuffTimer ?? 0) > 0.05 ||
                  (myActor.permanentDamageBonus ?? 0) > 0.01 ||
                  (myActor.permanentSpeedBonus ?? 0) > 0.05 ||
                  (myActor.permanentMaxHpStacks ?? 0) > 0) && (
                  <div className="hidden lg:flex flex-wrap items-center gap-1 mt-0.5">
                    {myActor.awakened && (
                      <span
                        data-testid="awakened-badge"
                        className="px-1.5 py-0.2 rounded bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 border border-amber-600 font-display font-bold text-[8px] leading-tight shrink-0"
                      >
                        ★ AWAKENED
                      </span>
                    )}
                    {(myActor.strengthBuffTimer ?? 0) > 0.05 && (
                      <span
                        data-testid="strength-buff-badge"
                        className="px-1 rounded bg-rose-600 text-amber-200 font-mono-num font-bold text-[8px]"
                      >
                        +STR {(myActor.strengthBuffTimer ?? 0).toFixed(1)}s
                      </span>
                    )}
                    {(myActor.permanentDamageBonus ?? 0) > 0.01 && (
                      <span className="px-1 rounded bg-rose-700 text-white font-mono-num font-bold text-[8px]">
                        +{Math.round((myActor.permanentDamageBonus ?? 0) * 100)}% DMG
                      </span>
                    )}
                    {(myActor.permanentSpeedBonus ?? 0) > 0.05 && (
                      <span className="px-1 rounded bg-teal-600 text-white font-mono-num font-bold text-[8px]">
                        +{(myActor.permanentSpeedBonus ?? 0).toFixed(1)} SPD
                      </span>
                    )}
                    {(myActor.permanentMaxHpStacks ?? 0) > 0 && (
                      <span className="px-1 rounded bg-emerald-600 text-white font-mono-num font-bold text-[8px]">
                        +{(myActor.permanentMaxHpStacks ?? 0) * 20}% HP
                      </span>
                    )}
                    {myActor.primeDomainBuff && (
                      <span className="px-1 rounded bg-rose-700 text-amber-200 font-display font-bold text-[8px]">
                        CRUCIBLE OD
                      </span>
                    )}
                    {myActor.jmDashActive && (
                      <span className="px-1 rounded bg-amber-300 text-slate-950 font-display font-bold text-[8px]">
                        FLASH STEP
                      </span>
                    )}
                    {myActor.stealthed && (
                      <span
                        data-testid="stealth-status-badge"
                        className="px-1 rounded bg-emerald-600 text-white font-display font-bold text-[8px]"
                      >
                        STEALTH
                      </span>
                    )}
                    {myActor.inSmokeCloud && (
                      <span
                        data-testid="smoke-status-badge"
                        className="px-1 rounded bg-slate-700 text-slate-100 font-display font-bold text-[8px]"
                      >
                        SMOKE
                      </span>
                    )}
                    {myActor.inWater && (
                      <span className="px-1 rounded bg-cyan-600 text-white font-display font-bold text-[8px]">
                        WATER
                      </span>
                    )}
                    {myActor.inLava && (
                      <span className="px-1 rounded bg-orange-600 text-white font-display font-bold text-[8px]">
                        LAVA
                      </span>
                    )}
                    {myActor.insideBuildingId && (
                      <span className="px-1 rounded bg-slate-700 text-white font-display font-bold text-[8px]">
                        INDOOR
                      </span>
                    )}
                    {(myActor.silencedTimer ?? 0) > 0.05 && (
                      <span className="px-1 rounded bg-purple-600 text-white font-bold text-[8px]">SILENCED</span>
                    )}
                    {myActor.isOverdrive && (
                      <span className="px-1 rounded bg-rose-600 text-white font-display font-bold text-[8px]">
                        OD
                      </span>
                    )}
                    {myActor.isStunned && (
                      <span className="px-1 rounded bg-amber-400 text-slate-950 font-bold text-[8px]">STUN</span>
                    )}
                    {!myActor.isStunned && myActor.whiffTimer > 0 && (
                      <span className="px-1 rounded bg-orange-500 text-white font-bold text-[8px]">OPEN</span>
                    )}
                    {myActor.superArmor && (
                      <span className="px-1 rounded bg-orange-400 text-slate-950 font-bold text-[8px]">ARMOR</span>
                    )}
                    {myActor.isFlying && (
                      <span className="px-1 rounded bg-amber-300 text-slate-950 font-bold text-[8px]">FLY</span>
                    )}
                    {(myActor.perfectEvadeTimer ?? 0) > 0 && (
                      <span className="px-1 rounded bg-emerald-500 text-white font-bold text-[8px]">EVADE</span>
                    )}
                    {myActor.parryWindow && (
                      <span className="px-1 rounded bg-amber-400 text-slate-950 font-bold text-[8px]">PARRY</span>
                    )}
                    {!myActor.parryWindow && myActor.shieldActive && (
                      <span className="px-1 rounded bg-sky-500 text-white font-bold text-[8px]">GUARD</span>
                    )}
                  </div>
                )}

                {/* Skewed HP Bar + Delayed Damage Trail (GPU scaleX, pure CSS transition) */}
                <div className="relative h-2 sm:h-2.5 w-full bg-slate-200 rounded-sm overflow-hidden my-1 -skew-x-6 border border-slate-300">
                  <div
                    className="absolute inset-y-0 left-0 w-full origin-left bg-rose-300 transition-transform duration-500 ease-out"
                    style={{ transform: `scaleX(${myHpPct / 100})` }}
                  />
                  <div
                    className="relative h-full w-full origin-left transition-transform duration-75"
                    style={{
                      transform: `scaleX(${myHpPct / 100})`,
                      backgroundColor:
                        myActor.isOverdrive
                          ? '#e11d48'
                          : myHpPct > 55
                          ? '#16a34a'
                          : myHpPct > 28
                          ? '#d97706'
                          : '#e11d48',
                    }}
                  />
                </div>

                {/* Stamina + Chi Dual Resource Bars (GPU scaleX; numbers hidden on mobile to avoid clutter) */}
                <div className="grid grid-cols-2 gap-1.5 items-center">
                  <div className="flex items-center gap-1">
                    <div className="h-1.5 flex-1 bg-slate-200 rounded-full overflow-hidden border border-slate-300">
                      <div
                        className="h-full w-full origin-left transition-transform duration-75"
                        style={{
                          transform: `scaleX(${myStamPct / 100})`,
                          backgroundColor: myStamPct < 20 ? '#e11d48' : '#f59e0b',
                        }}
                      />
                    </div>
                    <span className="hidden lg:inline font-mono-num text-[8px] font-bold text-amber-700 shrink-0">
                      {Math.round(myActor.stamina)}S
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div
                      className={`h-1.5 flex-1 bg-slate-200 rounded-full overflow-hidden border ${
                        myActor.awakened ? 'border-amber-400' : 'border-slate-300'
                      }`}
                    >
                      <div
                        className={`h-full w-full origin-left transition-transform duration-75 ${
                          myActor.awakened ? 'bg-gradient-to-r from-sky-400 via-cyan-400 to-amber-300' : 'bg-sky-500'
                        }`}
                        style={{ transform: `scaleX(${myMpPct / 100})` }}
                      />
                    </div>
                    <span data-testid="player-chi-text" className="hidden lg:inline font-mono-num text-[8px] font-bold text-sky-700 shrink-0">
                      {Math.round(myActor.mana)}C
                    </span>
                  </div>
                </div>

                {/* Stagger Meter + Passive Readout (desktop >= lg only) */}
                <div className="hidden lg:flex mt-1 items-center justify-between gap-1 text-[8px]">
                  <div className="flex items-center gap-1 flex-1 min-w-0">
                    <span className="text-slate-600 font-bold shrink-0">STAG</span>
                    <div className="h-1 flex-1 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full w-full origin-left transition-transform duration-75"
                        style={{
                          transform: `scaleX(${myStagPct / 100})`,
                          backgroundColor: myStagPct >= 75 ? '#e11d48' : '#ea580c',
                        }}
                      />
                    </div>
                  </div>
                  {passiveInfo && (
                    <span
                      className={`font-bold truncate ${
                        passiveInfo.active ? 'text-amber-700' : 'text-slate-600'
                      }`}
                    >
                      {passiveInfo.label}
                    </span>
                  )}
                </div>

                {/* Domain Expansion Meter (hidden in Gun Supply Havoc) */}
                {!isGunHavoc && (
                  <div className="mt-1 flex items-center gap-1 text-[8px]">
                    <span className="hidden lg:inline text-purple-700 font-bold shrink-0">DOM</span>
                    <div className="h-1 lg:h-1.5 flex-1 bg-slate-200 rounded-full overflow-hidden border border-purple-300/60">
                      <div
                        className={`h-full w-full origin-left transition-transform duration-100 ${
                          (myActor.domainGauge ?? 0) >= 100
                            ? 'bg-gradient-to-r from-purple-500 via-fuchsia-400 to-amber-300'
                            : 'bg-purple-500'
                        }`}
                        style={{
                          transform: `scaleX(${Math.max(0, Math.min(100, myActor.domainGauge ?? 0)) / 100})`,
                        }}
                      />
                    </div>
                    <span
                      data-testid="domain-gauge-text"
                      className={`hidden lg:inline font-mono-num font-bold shrink-0 ${
                        (myActor.domainGauge ?? 0) >= 100 ? 'text-purple-700' : 'text-slate-700'
                      }`}
                    >
                      {Math.round(myActor.domainGauge ?? 0)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Persistent Combo Counter Widget */}
              {room.phase === 'combat' && !myActor.isKO && comboHits > 0 && (
                <div
                  className={`pointer-events-none rounded-xl border px-2 py-0.5 bg-white/95 shadow-xs transition-colors ${
                    isNarrowPortrait ? 'w-[126px]' : isCompactScreen ? 'w-[160px]' : 'w-[208px] sm:w-[232px]'
                  } ${
                    isFrenzyMode
                      ? 'border-rose-500 animate-frenzy-combo-pulse'
                      : comboHits >= 5
                      ? 'border-amber-500'
                      : 'border-sky-500'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1 min-w-0">
                      <span
                        key={comboHits}
                        className="font-display font-bold font-mono-num text-xs sm:text-sm text-amber-600 animate-combo-pop leading-none"
                      >
                        {comboMultiplier.toFixed(1)}×
                      </span>
                      <span className="font-display font-bold text-[10px] text-slate-900 font-mono-num truncate">
                        {comboHits} HIT{comboHits > 1 ? 'S' : ''}
                      </span>
                    </div>
                    <span className="text-[9px] font-display font-bold uppercase text-sky-700 shrink-0">
                      {isFrenzyMode ? 'FRENZY' : `${comboTimeLeft.toFixed(1)}s`}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full w-full origin-left bg-sky-600 transition-transform duration-75"
                      style={{ transform: `scaleX(${comboTimerPct / 100})` }}
                    />
                  </div>
                </div>
              )}

              {/* Compact Opponent Cards below Player Card on compact/landscape phones (< lg) */}
              {visibleOtherActors.length > 0 && (
                <div className="hidden sm:flex lg:hidden items-center gap-1 max-w-[240px] overflow-x-auto no-scrollbar">
                  {visibleOtherActors.slice(0, 2).map((a) => {
                    const spec = FIGHTER_BY_ID[a.fighterId];
                    const isTarget = a.playerId === targetId;
                    const hpPct = Math.max(0, Math.round((a.hp / a.maxHp) * 100));
                    return (
                      <button
                        key={a.playerId}
                        type="button"
                        onClick={() => !a.isKO && onSelectTarget(a.playerId)}
                        className={`ui-interactive shrink-0 min-w-[92px] max-w-[116px] rounded-lg px-1.5 py-0.5 border text-left cursor-pointer shadow-xs ${
                          a.isKO
                            ? 'bg-slate-100 border-slate-200 opacity-50'
                            : isTarget
                            ? 'bg-white border-rose-500 ring-1 ring-rose-300'
                            : 'bg-white/95 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[8px] leading-tight">
                          <span className="font-bold text-slate-900 truncate">{a.name}</span>
                          <span className="font-mono-num font-bold text-slate-800">{a.hp}</span>
                        </div>
                        <div className="h-1 w-full bg-slate-200 rounded-sm overflow-hidden my-0.5">
                          <div
                            className="h-full w-full origin-left transition-transform duration-100"
                            style={{ transform: `scaleX(${hpPct / 100})`, backgroundColor: spec.color }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Opponent Compact Cards (desktop >= lg inline strip) */}
          <div className="hidden lg:flex items-center gap-1 max-w-[300px] xl:max-w-[440px] min-w-0 overflow-x-auto no-scrollbar">
            {visibleOtherActors.map((a) => {
              const spec = FIGHTER_BY_ID[a.fighterId];
              const isTarget = a.playerId === targetId;
              const hpPct = Math.max(0, Math.round((a.hp / a.maxHp) * 100));
              const stagPct = Math.max(0, Math.min(100, a.stagger));
              return (
                <button
                  key={a.playerId}
                  type="button"
                  onClick={() => !a.isKO && onSelectTarget(a.playerId)}
                  className={`ui-interactive shrink-0 min-w-[98px] max-w-[132px] rounded-lg px-2 py-1 border text-left cursor-pointer shadow-xs ${
                    a.isKO
                      ? 'bg-slate-100 border-slate-200 opacity-50'
                      : isTarget
                      ? 'bg-white border-rose-500 ring-1 ring-rose-300'
                      : 'bg-white/95 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] leading-tight">
                    <span className="font-bold text-slate-900 truncate">{a.name}</span>
                    <span className="font-mono-num font-bold text-slate-800">{a.hp}</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 rounded-sm overflow-hidden my-0.5">
                    <div
                      className="h-full w-full origin-left transition-transform duration-100"
                      style={{ transform: `scaleX(${hpPct / 100})`, backgroundColor: spec.color }}
                    />
                  </div>
                  <div className="h-0.5 w-full bg-slate-200 rounded-full overflow-hidden mb-0.5">
                    <div
                      className="h-full w-full origin-left transition-transform duration-100"
                      style={{
                        transform: `scaleX(${stagPct / 100})`,
                        backgroundColor: a.isStunned ? '#e11d48' : '#d97706',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[8px] leading-none">
                    <span className="font-display font-bold" style={{ color: LIGHT_TEXT_BY_FIGHTER[a.fighterId] }}>
                      {spec.name}
                    </span>
                    <span className="font-bold text-slate-500 truncate">
                      {a.isStunned ? 'STUN!' : a.isOverdrive ? 'OD' : `${a.kills}KO`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Top-Right KOs + Synced Coins (Desktop) + Admin + Menu Controls */}
        <div className="relative flex flex-col items-end gap-1 flex-1 min-w-0 pointer-events-auto">
          <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end">
            {myActor && (
              <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/95 border border-slate-200 shadow-xs font-mono-num text-[10px] font-bold text-rose-700">
                <Swords className="w-3 h-3 text-rose-600" />
                <span>{myActor.kills} KO</span>
              </div>
            )}

            {(cloudUser || account) && (
              <div className="hidden lg:flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 shadow-xs font-mono-num text-[10px] font-bold text-amber-900">
                <Coins className="w-3 h-3 text-amber-600" />
                <span>{cloudUser?.coins ?? account?.coins ?? 0}</span>
              </div>
            )}

            {isAdmin && onOpenAdminMonitor && (
              <button
                type="button"
                data-testid="admin-monitor-btn"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiClick');
                  onOpenAdminMonitor();
                }}
                className="ui-interactive min-h-[30px] sm:min-h-[34px] px-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 border border-slate-950 text-[10px] font-display font-bold flex items-center gap-1 cursor-pointer shadow-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Admin</span>
              </button>
            )}

            <div
              data-testid="perf-badge"
              className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700 font-mono-num text-[10px] font-bold text-slate-100 whitespace-nowrap"
            >
              <span
                ref={fpsSpanRef}
                className={fps >= 50 ? 'text-emerald-400' : fps >= 30 ? 'text-amber-300' : 'text-rose-400'}
              >
                {fps} FPS
              </span>
              <span className="text-slate-500">·</span>
              <span ref={frameMsSpanRef} className="text-sky-300">
                {frameTimeMs.toFixed(1)}ms
              </span>
              <span className="text-slate-500">·</span>
              <span
                ref={pingSpanRef}
                className={isLocalMatch ? 'text-emerald-300' : 'text-amber-300'}
              >
                {isLocalMatch ? 'LOCAL (0ms)' : pingMs !== null ? `${pingMs}ms` : '--'}
              </span>
            </div>

            <RoomChatBox
              messages={chatMessages}
              playerId={playerId}
              unreadCount={unreadChatCount}
              isOpen={chatOpen}
              inMatch
              onToggleOpen={onToggleChat}
              onSendMessage={onSendChat}
            />

            {/* Compact Tools / Audio / Fullscreen / Graphics / Training Drawer Toggle */}
            <button
              type="button"
              data-testid="mobile-tools-btn"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('uiClick');
                setMobileToolsOpen((prev) => !prev);
              }}
              title="Menu & Graphics Settings"
              className="lg:hidden ui-interactive min-h-[34px] px-2.5 rounded-lg bg-white/95 hover:bg-slate-100 border border-slate-300 text-slate-800 flex items-center gap-1 cursor-pointer shadow-xs text-[10px] font-display font-bold"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-700" />
              <span className="hidden sm:inline">Menu</span>
            </button>

            <div className="hidden lg:flex items-center gap-1.5">
              {onChangeQualityPreset && (
                <div
                  role="group"
                  aria-label="Graphics Quality"
                  className="ui-interactive flex items-center gap-0.5 p-0.5 rounded-lg bg-white/95 border border-slate-300 shadow-xs"
                >
                  {(['auto', 'low', 'medium', 'high'] as const).map((preset) => {
                    const active = qualityPreset === preset;
                    const label = preset === 'medium' ? 'Med' : preset.charAt(0).toUpperCase() + preset.slice(1);
                    return (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`quality-preset-${preset}`}
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.play('uiSelect');
                          onChangeQualityPreset(preset);
                        }}
                        className={`min-h-[30px] px-2 rounded-md text-[10px] font-display font-bold transition cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-amber-300 shadow-xs'
                            : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
              <FullscreenControls compact lockLandscape />
              <MusicToggleButton compact variant="light" />
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  const nextMuted = soundEngine.toggleMute();
                  setMuted(nextMuted);
                  if (!nextMuted) soundEngine.play('uiClick');
                }}
                title="Toggle Audio"
                className="ui-interactive min-h-[34px] min-w-[34px] rounded-lg bg-white/95 hover:bg-slate-100 border border-slate-300 text-slate-800 flex items-center justify-center cursor-pointer shadow-xs"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 text-slate-500" /> : <Volume2 className="w-3.5 h-3.5 text-amber-600" />}
              </button>
            </div>

            <button
              type="button"
              data-testid="exit-match-btn"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('transitionWhoosh');
                onLeave();
              }}
              title="Exit Match Back to Menu"
              className="ui-interactive min-h-[34px] px-2.5 text-[11px] rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-700 font-display font-bold text-white flex items-center gap-1 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 text-white" />
              <span className="lg:hidden">EXIT</span>
              <span className="hidden lg:inline">EXIT / LEAVE</span>
            </button>
          </div>

          {/* Mobile Compact Dropdown Drawer (keeps top screen clean) */}
          {mobileToolsOpen && (
            <div className="lg:hidden absolute top-10 right-0 z-40 w-[252px] rounded-xl bg-white/98 border border-slate-300 p-2.5 shadow-xl flex flex-col gap-2 animate-modal-pop">
              <div className="flex items-center justify-between gap-1.5">
                <FullscreenControls compact lockLandscape />
                <MusicToggleButton compact variant="light" />
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    const nextMuted = soundEngine.toggleMute();
                    setMuted(nextMuted);
                    if (!nextMuted) soundEngine.play('uiClick');
                  }}
                  className="flex-1 min-h-[34px] px-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 flex items-center justify-center gap-1 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5 text-slate-500" /> : <Volume2 className="w-3.5 h-3.5 text-amber-600" />}
                  <span>{muted ? 'Unmute' : 'SFX'}</span>
                </button>
              </div>
              {onChangeQualityPreset && (
                <div className="space-y-1 pt-1 border-t border-slate-200">
                  <div className="text-[10px] font-display font-bold text-slate-600">
                    Graphics Quality
                  </div>
                  <div
                    role="group"
                    aria-label="Graphics Quality"
                    className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200"
                  >
                    {(['auto', 'low', 'medium', 'high'] as const).map((preset) => {
                      const active = qualityPreset === preset;
                      const label = preset === 'medium' ? 'Med' : preset.charAt(0).toUpperCase() + preset.slice(1);
                      return (
                        <button
                          key={preset}
                          type="button"
                          data-testid={`mobile-quality-preset-${preset}`}
                          onClick={() => {
                            soundEngine.unlock();
                            soundEngine.play('uiSelect');
                            onChangeQualityPreset(preset);
                          }}
                          className={`min-h-[34px] rounded-md text-[10px] font-display font-bold transition cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-slate-900 text-amber-300 shadow-xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {room.isTrainingMode && room.trainingConfig && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        soundEngine.unlock();
                        soundEngine.play('uiClick');
                        onTrainingConfig?.({ dummyEnabled: !room.trainingConfig?.dummyEnabled });
                      }}
                      className={`min-h-[34px] px-2 rounded-lg border text-[10px] font-mono-num font-bold cursor-pointer ${
                        room.trainingConfig.dummyEnabled
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                          : 'bg-slate-50 border-slate-300 text-slate-600'
                      }`}
                    >
                      Dummy: {room.trainingConfig.dummyEnabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        soundEngine.unlock();
                        soundEngine.play('uiClick');
                        onTrainingConfig?.({ zeroCooldowns: !room.trainingConfig?.zeroCooldowns });
                      }}
                      className={`min-h-[34px] px-2 rounded-lg border text-[10px] font-mono-num font-bold cursor-pointer ${
                        room.trainingConfig.zeroCooldowns
                          ? 'bg-amber-50 border-amber-400 text-amber-800'
                          : 'bg-slate-50 border-slate-300 text-slate-600'
                      }`}
                    >
                      Zero CD: {room.trainingConfig.zeroCooldowns ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  {onDebugAction && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.play('uiSelect');
                          onDebugAction('awakenP1');
                          setMobileToolsOpen(false);
                        }}
                        className="min-h-[34px] px-2 rounded-lg border border-amber-500 bg-amber-400 text-slate-950 text-[10px] font-display font-bold cursor-pointer inline-flex items-center justify-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Awaken</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.play('uiSelect');
                          onDebugAction('triggerCutscene');
                          setMobileToolsOpen(false);
                        }}
                        className="min-h-[34px] px-2 rounded-lg border border-sky-600 bg-sky-500 text-white text-[10px] font-display font-bold cursor-pointer inline-flex items-center justify-center gap-1"
                      >
                        <Flame className="w-3 h-3" />
                        <span>Cutscene</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Desktop Training Controls (>= lg) */}
          {room.isTrainingMode && room.trainingConfig && (
            <div className="hidden lg:flex items-center gap-1 flex-wrap justify-end">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiClick');
                  onTrainingConfig?.({ dummyEnabled: !room.trainingConfig?.dummyEnabled });
                }}
                className={`ui-interactive px-2 py-1 rounded-lg border text-[10px] font-mono-num font-bold cursor-pointer shadow-xs ${
                  room.trainingConfig.dummyEnabled
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                    : 'bg-white/95 border-slate-300 text-slate-600'
                }`}
              >
                Dummy: {room.trainingConfig.dummyEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                disabled={!isHost}
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiClick');
                  onTrainingConfig?.({ zeroCooldowns: !room.trainingConfig?.zeroCooldowns });
                }}
                className={`ui-interactive px-2 py-1 rounded-lg border text-[10px] font-mono-num font-bold cursor-pointer shadow-xs ${
                  room.trainingConfig.zeroCooldowns
                    ? 'bg-amber-50 border-amber-400 text-amber-800'
                    : 'bg-white/95 border-slate-300 text-slate-600'
                }`}
              >
                Zero CD: {room.trainingConfig.zeroCooldowns ? 'ON' : 'OFF'}
              </button>
              {onDebugAction && (
                <>
                  <button
                    type="button"
                    data-testid="training-awaken-btn"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.play('uiSelect');
                      onDebugAction('awakenP1');
                    }}
                    className="ui-interactive px-2 py-1 rounded-lg border border-amber-500 bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-display font-bold cursor-pointer shadow-xs inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Activate Awakening</span>
                  </button>
                  <button
                    type="button"
                    data-testid="training-cutscene-btn"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.play('uiSelect');
                      onDebugAction('triggerCutscene');
                    }}
                    className="ui-interactive px-2 py-1 rounded-lg border border-sky-600 bg-sky-500 hover:bg-sky-400 text-white text-[10px] font-display font-bold cursor-pointer shadow-xs inline-flex items-center gap-1"
                  >
                    <Flame className="w-3 h-3" />
                    <span>Play Cutscene</span>
                  </button>
                </>
              )}
            </div>
          )}

          {room.isTrainingMode && room.trainingConfig?.dummyEnabled && dummyActor && (
            <div
              data-testid="dummy-dps-meter"
              className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900/95 border border-sky-500/70 text-slate-100 shadow-xs font-mono-num text-[10px]"
            >
              <div className="flex items-baseline gap-1">
                <span className="text-[9px] uppercase tracking-wider text-sky-300 font-bold">Dummy DPS</span>
                <span
                  data-testid="dummy-dps-value"
                  className={`text-xs font-bold ${
                    (dummyActor.dummyDps ?? 0) > 0 ? 'text-sky-400' : 'text-slate-300'
                  }`}
                >
                  {(dummyActor.dummyDps ?? 0).toFixed(1)}
                </span>
              </div>
              <span className="text-slate-600">·</span>
              <div className="flex items-baseline gap-1">
                <span className="text-[9px] text-slate-400">PK</span>
                <span className="font-bold text-amber-300">
                  {(dummyActor.dummyPeakDps ?? 0).toFixed(1)}
                </span>
              </div>
              <span className="hidden sm:inline text-slate-600">·</span>
              <div className="hidden sm:flex items-baseline gap-1">
                <span className="text-[9px] text-slate-400">DMG</span>
                <span className="font-bold text-emerald-300">
                  {dummyActor.dummyBurstDamage ?? 0}
                </span>
              </div>
              {isHost && (
                <button
                  type="button"
                  data-testid="reset-dummy-dps-btn"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiClick');
                    onTrainingConfig?.({ resetDummyDps: true });
                  }}
                  className="ui-interactive ml-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-bold text-slate-200 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* TOP-EDGE RING TIMER & BATTLEFIELD EVENT BAR (Clean single badge on mobile, never overlaps top-right/left) */}
      {room.phase === 'combat' && (
        <div
          data-testid="ring-timer-bar"
          className={`fixed left-1/2 -translate-x-1/2 z-15 pointer-events-none flex flex-col items-center gap-1 max-w-[94vw] ${
            isNarrowPortrait ? 'top-[76px]' : 'top-2 lg:top-[54px]'
          }`}
        >
          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            {room.isTrainingMode ? (
              <div className="px-2.5 py-0.5 rounded-lg border bg-white/95 border-emerald-400 font-mono-num text-[10px] sm:text-xs font-bold text-emerald-800 shadow-sm whitespace-nowrap">
                <span className="lg:hidden">TRAINING</span>
                <span className="hidden lg:inline">TRAINING AREA · {MAP_BY_ID[room.mapId].name.toUpperCase()}</span>
              </div>
            ) : (
              <div
                className={`px-2.5 py-0.5 rounded-lg border font-mono-num text-[10px] sm:text-xs font-bold shadow-sm ${
                  stormActive
                    ? 'bg-rose-600 border-rose-700 text-white'
                    : ringInSec <= 15
                    ? 'bg-amber-100 border-amber-400 text-amber-900'
                    : 'bg-white/95 border-slate-300 text-slate-900'
                }`}
              >
                {stormActive
                  ? `STORM · ${Math.round(stormRadius)}m`
                  : `RING ${ringCountdownLabel}`}
              </div>
            )}

            {!room.isTrainingMode && !isGunHavoc && orbCountdownSec !== null && (
              <div
                data-testid="orb-spawn-timer"
                className="px-2.5 py-0.5 rounded-lg border bg-cyan-50 border-cyan-400 font-mono-num text-[10px] sm:text-xs font-bold text-cyan-900 shadow-sm whitespace-nowrap"
              >
                {orbCountdownSec > 0
                  ? initialActors > 2
                    ? `ORBS IN ${orbCountdownLabel}`
                    : `ORBS ${orbCountdownLabel}`
                  : 'ORBS READY'}
              </div>
            )}
            {!room.isTrainingMode && !isGunHavoc && Number.isFinite(activeOrbsMinRemaining) && (
              <div
                data-testid="orb-active-lifespan"
                className={`px-2.5 py-0.5 rounded-lg border font-mono-num text-[10px] sm:text-xs font-bold shadow-sm whitespace-nowrap ${
                  activeOrbsMinRemaining <= 5
                    ? 'bg-rose-600 border-rose-300 text-white animate-pulse'
                    : 'bg-amber-100 border-amber-400 text-amber-950'
                }`}
              >
                AWAKENING ORBS: {Math.max(0, activeOrbsMinRemaining).toFixed(1)}s
              </div>
            )}

            {!room.isTrainingMode && isGunHavoc && (
              <div
                data-testid="gun-havoc-wave-bar"
                className="px-2.5 py-0.5 rounded-lg bg-slate-950/92 border border-emerald-400 text-emerald-200 font-mono-num text-[10px] sm:text-xs font-bold shadow-sm flex items-center gap-1.5 whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
                <span>WAVE {(snapshot?.supplyWave ?? 0) + 1}</span>
                <span className="text-slate-400">·</span>
                <span className="text-amber-300">
                  DROP IN {Math.max(0, Math.ceil(snapshot?.nextSupplyDropIn ?? 30))}s
                </span>
                <span className="text-slate-400">·</span>
                <span style={{ color: myGunSpec.color }}>
                  {myGunSpec.shortLabel}
                  {!myGunSpec.isMelee ? ` (${myActor?.gunAmmo ?? 0})` : ''}
                </span>
              </div>
            )}

            {!room.isSoloPractice && !room.isTrainingMode && !battleEvent && (
              <div className="hidden lg:flex text-xs font-mono-num font-semibold text-slate-800 bg-white/95 border border-slate-300 px-2.5 py-0.5 rounded-lg shadow-sm items-center gap-1.5">
                <span className="font-display font-bold text-amber-700">
                  {GAME_MODE_BY_ID[room.gameMode]?.shortLabel ?? 'CLASSIC'}
                </span>
                <span>·</span>
                <span>
                  {room.gameMode === 'classic'
                    ? `R${room.roundNumber} · FT${room.winsToWin}`
                    : MAP_BY_ID[room.mapId].name}
                </span>
              </div>
            )}

            {/* Game Mode Live Objectives: Squad Scoreboard / KOTH Timer / Raid Boss HP / Sudden Death */}
            {!room.isTrainingMode && room.gameMode === 'squad_clash' && snapshot?.teamScores && (
              <div
                data-testid="mode-scoreboard-squad"
                className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white border border-purple-400 font-mono-num text-[10px] sm:text-xs font-bold shadow-sm flex items-center gap-2"
              >
                <span className="text-sky-300">ALPHA {snapshot.teamScores.alpha}</span>
                <span className="text-slate-400">/ 10</span>
                <span className="text-rose-300">BETA {snapshot.teamScores.beta}</span>
              </div>
            )}

            {!room.isTrainingMode && room.gameMode === 'koth' && snapshot?.kothZone && (
              <div
                data-testid="mode-koth-bar"
                className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-400 text-amber-950 font-mono-num text-[10px] sm:text-xs font-bold shadow-sm flex items-center gap-1.5"
              >
                <Crown className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {snapshot.kothZone.contested
                    ? 'CONTESTED!'
                    : snapshot.kothZone.controllerName
                    ? `HILL: ${snapshot.kothZone.controllerName}`
                    : 'CAPTURE HILL'}
                </span>
                {snapshot.modeTimer !== null && snapshot.modeTimer !== undefined && (
                  <span className="text-amber-700">· {Math.ceil(snapshot.modeTimer)}s</span>
                )}
              </div>
            )}

            {!room.isTrainingMode && room.gameMode === 'raid_boss' && (() => {
              const boss = snapshot?.raidBossId
                ? actors.find((a) => a.playerId === snapshot.raidBossId)
                : actors.find((a) => a.isRaidBoss);
              if (!boss) return null;
              const bossPct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
              return (
                <div
                  data-testid="mode-raid-boss-bar"
                  className="px-2.5 py-1 rounded-lg bg-slate-950/95 border border-rose-500 text-white font-mono-num text-[10px] shadow-sm flex items-center gap-2 min-w-[170px]"
                >
                  <span className="text-rose-300 font-display font-bold truncate">
                    BOSS {boss.name}
                  </span>
                  <div className="h-2 flex-1 bg-slate-800 rounded-full overflow-hidden min-w-[60px]">
                    <div
                      className="h-full w-full origin-left bg-gradient-to-r from-rose-500 to-amber-400 transition-transform duration-100"
                      style={{ transform: `scaleX(${bossPct / 100})` }}
                    />
                  </div>
                  <span className="text-rose-200 font-bold">{boss.hp}</span>
                </div>
              );
            })()}
          </div>

          {/* Casting Domain 3-Stage Banner (shows immediately after 0.5s corner toast) */}
          {castingDomain && castingDomain.elapsed >= 0.5 && (() => {
            const totalRem = Math.max(0, castingDomain.duration - castingDomain.elapsed);
            const phaseLabel =
              castingDomain.phase === 'escape_window'
                ? 'DASH OUT!'
                : castingDomain.phase === 'sealed_cancelable'
                ? 'HIT CASTER!'
                : 'BUILDING';
            const accentCss = resolveSkinVfxPalette(castingDomain.fighterId, castingDomain.skinId).primaryCss;
            const isCasterMe = castingDomain.casterId === playerId;
            return (
              <div
                data-testid="casting-domain-banner"
                className="px-2 py-0.5 sm:px-3 sm:py-1 rounded-lg bg-slate-950/94 border text-white shadow-sm flex items-center gap-1.5 sm:gap-2 flex-nowrap whitespace-nowrap max-w-[92vw]"
                style={{ borderColor: accentCss }}
              >
                <span className="font-manga text-[10px] sm:text-xs tracking-wider text-amber-300 truncate max-w-[140px] sm:max-w-none">
                  {castingDomain.domainName.toUpperCase()}
                </span>
                <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-white/25 font-display text-[8px] sm:text-[9px] font-bold uppercase text-sky-200 shrink-0">
                  {phaseLabel}
                </span>
                {isCasterMe && castingDomain.phase === 'building' && (
                  <span className="hidden sm:inline px-1.5 py-0.2 rounded bg-rose-600 text-white font-display text-[9px] font-bold">
                    IMMOBILE
                  </span>
                )}
                <span className="font-mono-num text-[9px] sm:text-[10px] text-amber-300 font-bold shrink-0">
                  {totalRem.toFixed(1)}s
                </span>
              </div>
            );
          })()}

          {/* Active Domain Expansion Banner */}
          {activeDomain && (
            <div
              data-testid="active-domain-banner"
              className="px-2 py-0.5 sm:px-3 rounded-lg bg-slate-950/92 border text-white shadow-sm flex items-center gap-1.5 sm:gap-2 flex-nowrap whitespace-nowrap max-w-[92vw]"
              style={{ borderColor: resolveSkinVfxPalette(activeDomain.fighterId, activeDomain.skinId).primaryCss }}
            >
              <span className="font-manga text-[10px] sm:text-xs tracking-wider text-amber-300 truncate max-w-[165px] sm:max-w-none">
                {activeDomain.domainName.toUpperCase()}
              </span>
              <span className="font-mono-num text-[9px] sm:text-[10px] text-sky-200 font-bold shrink-0">
                {activeDomain.remaining.toFixed(1)}s
              </span>
              {activeDomain.fighterId === 'jm' &&
                (activeDomain.ownerId === playerId || activeDomain.trappedIds?.includes(playerId)) && (
                  <span
                    data-testid="jm-overhead-badge"
                    className="hidden sm:inline px-1.5 py-0.2 rounded bg-cyan-400 text-slate-950 font-display text-[9px] font-black uppercase"
                  >
                    OVERHEAD LASER WEB
                  </span>
                )}
              {activeDomain.fighterId === 'prime' && (
                <span className="hidden sm:inline px-1.5 py-0.2 rounded bg-rose-500 text-amber-200 font-display text-[9px] font-black uppercase">
                  METEOR FISTS · OVERDRIVE
                </span>
              )}
              {activeDomain.fighterId === 'damen' && (
                <span className="px-1.5 py-0.2 rounded bg-amber-400 text-slate-950 font-mono-num text-[8px] sm:text-[9px] font-black shrink-0">
                  {activeDomain.jackpotActive
                    ? '★ JACKPOT!'
                    : `HITS ${Math.min(3, activeDomain.jackpotHits ?? 0)}/3`}
                </span>
              )}
            </div>
          )}

          {/* ULTRA-SLIM TOP DOMAIN CLASH BAR (Tucked directly under Ring Timer; zero arena obstruction on phones) */}
          {activeDomainClash && (() => {
            const dc = activeDomainClash;
            const p1Dmg = Math.round(dc.p1Damage ?? dc.p1Mashes ?? 0);
            const p2Dmg = Math.round(dc.p2Damage ?? dc.p2Mashes ?? 0);
            const p1SharePct = Math.max(8, Math.min(92, 50 - dc.balance * 42));
            return (
              <div
                data-testid="domain-clash-overlay"
                className="w-[248px] lg:w-[390px] max-w-[92vw] rounded-lg bg-slate-950/94 border border-purple-400 px-2 py-1 lg:px-3 lg:py-1.5 text-center text-white shadow-lg"
              >
                <div className="flex items-center justify-between gap-1.5 text-[9px] lg:text-[11px] font-display font-bold leading-none">
                  <span className="text-sky-300 truncate max-w-[78px] lg:max-w-[130px] font-mono-num">
                    {dc.p1Name} {p1Dmg}
                  </span>
                  <span className="font-mono-num text-amber-300 font-black shrink-0">
                    CLASH · {dc.remaining.toFixed(1)}s
                  </span>
                  <span className="text-rose-300 truncate max-w-[78px] lg:max-w-[130px] text-right font-mono-num">
                    {p2Dmg} {dc.p2Name}
                  </span>
                </div>
                <div className="h-1.5 lg:h-2 w-full bg-slate-800 rounded-full overflow-hidden flex mt-1 border border-white/25">
                  <div
                    className="h-full bg-sky-400 transition-all duration-75"
                    style={{ width: `${p1SharePct}%` }}
                  />
                  <div
                    className="h-full bg-rose-500 transition-all duration-75"
                    style={{ width: `${100 - p1SharePct}%` }}
                  />
                </div>
                <div className="hidden lg:block text-[9px] font-display font-bold uppercase tracking-wider text-amber-200 mt-0.5">
                  {domainClashInvolvesMe
                    ? 'DEAL MOST DAMAGE · M1 / Q / F / G'
                    : 'DOMAIN CLASH IN PROGRESS'}
                </div>
              </div>
            );
          })()}

          {outsideStorm && (
            <div className="px-3 py-0.5 rounded-lg bg-rose-600 border border-white text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider text-white">
              OUTSIDE SAFE ZONE — RETURN TO RING!
            </div>
          )}

          {battleEvent && (
            <div
              className="px-2.5 py-0.5 rounded-lg bg-white/95 border text-center shadow-xs flex items-center gap-2"
              style={{ borderColor: `#${battleEvent.colorHex.toString(16).padStart(6, '0')}` }}
            >
              <span className="font-display font-bold text-[10px] tracking-wider uppercase text-slate-900">
                {battleEvent.title}
              </span>
              <span className="font-mono-num text-[10px] font-bold text-rose-600">
                {(battleEvent.telegraphRemaining > 0
                  ? battleEvent.telegraphRemaining
                  : battleEvent.remaining
                ).toFixed(1)}
                s
              </span>
            </div>
          )}

          {room.mapId === 'temple' &&
            snapshot?.templeNpc?.active &&
            snapshot.templeNpc.hostile &&
            !snapshot.templeNpc.defeated && (() => {
              const npc = snapshot.templeNpc;
              const npcPct = Math.max(0, Math.min(100, (npc.hp / Math.max(1, npc.maxHp)) * 100));
              return (
                <div
                  data-testid="temple-npc-hp-bar"
                  className="px-2.5 py-1 rounded-lg bg-slate-950/95 border border-rose-500 text-white font-mono-num text-[10px] shadow-sm flex items-center gap-2 min-w-[190px]"
                >
                  <span className="text-rose-300 font-display font-bold truncate">
                    TEMPLE GUARDIAN ({FIGHTER_BY_ID[npc.fighterId].name})
                  </span>
                  <div className="h-2 flex-1 bg-slate-800 rounded-full overflow-hidden min-w-[60px]">
                    <div
                      className="h-full w-full origin-left bg-gradient-to-r from-rose-500 to-amber-400 transition-transform duration-100"
                      style={{ transform: `scaleX(${npcPct / 100})` }}
                    />
                  </div>
                  <span className="text-amber-300 font-bold">
                    {npc.hp}/{npc.maxHp}
                  </span>
                </div>
              );
            })()}
        </div>
      )}

      {/* SUNKEN BAMBOO TEMPLE INTERACTIVE NPC GUARDIAN DIALOGUE */}
      {room.phase === 'combat' &&
        room.mapId === 'temple' &&
        snapshot?.templeNpc?.active &&
        !snapshot.templeNpc.hostile &&
        !snapshot.templeNpc.defeated &&
        !npcByeDismissed &&
        myActor &&
        !myActor.isKO &&
        Math.hypot(myActor.x - snapshot.templeNpc.x, myActor.z - snapshot.templeNpc.z) <= 4.6 && (
          <div
            data-testid="temple-npc-dialogue"
            className="fixed bottom-24 sm:bottom-28 left-1/2 -translate-x-1/2 z-35 pointer-events-auto w-[90vw] max-w-[360px] rounded-2xl bg-white/98 border-2 border-sky-500 p-3.5 shadow-xl animate-modal-pop"
          >
            <div className="flex items-center gap-2 text-[10px] font-display font-bold uppercase tracking-wider text-sky-700">
              <MessageCircle className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Shrine Guardian · Optional Duel (Drops Awakening Orb)</span>
            </div>
            <p className="mt-1.5 text-sm font-display font-bold text-slate-950">
              &ldquo;Hello, who are you?&rdquo;
            </p>
            <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                data-testid="npc-dialogue-fight"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('fightHorn');
                  onNpcDialogue?.('fight');
                }}
                className="flex-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 border border-rose-800 text-white font-display font-bold text-xs cursor-pointer shadow-xs"
              >
                Hi, I&apos;m here to beat you
              </button>
              <button
                type="button"
                data-testid="npc-dialogue-bye"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.play('uiClick');
                  setNpcByeDismissed(true);
                  onNpcDialogue?.('bye');
                }}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-display font-bold text-xs cursor-pointer"
              >
                Talk to you later, bye
              </button>
            </div>
          </div>
        )}



      {/* CENTER-SCREEN REACTION HEADLOCK STRUGGLE BUTTON (Easy Tap/Click Reaction Time) */}
      {room.phase === 'combat' && headlockInvolvesMe && activeHeadlock && (() => {
        const isGrabber = activeHeadlock.grabberId === playerId;
        const myMashes = isGrabber ? activeHeadlock.grabberMashes : activeHeadlock.victimMashes;
        const foeMashes = isGrabber ? activeHeadlock.victimMashes : activeHeadlock.grabberMashes;
        const pct = Math.max(0, Math.min(100, (activeHeadlock.remaining / Math.max(0.1, activeHeadlock.duration)) * 100));
        const totalMashes = Math.max(1, myMashes + foeMashes);
        const myRatioPct = myMashes === foeMashes ? 50 : Math.round((myMashes / totalMashes) * 100);
        return (
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-35 pointer-events-auto w-[236px] sm:w-[290px] rounded-2xl bg-white/95 border-2 border-amber-500 px-3.5 py-2.5 shadow-xs text-center animate-modal-pop">
            <div className="flex items-center justify-between text-[11px] font-display font-bold uppercase">
              <span className={isGrabber ? 'text-amber-700' : 'text-rose-700'}>
                {isGrabber ? 'HEADLOCK! KEEP CONTROL' : 'TRAPPED! BREAK FREE'}
              </span>
              <span className="font-mono-num text-slate-900">{activeHeadlock.remaining.toFixed(1)}s</span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden my-1.5">
              <div className="h-full w-full origin-left bg-amber-500 transition-transform duration-75" style={{ transform: `scaleX(${pct / 100})` }} />
            </div>

            <button
              key={mashPulseKey}
              type="button"
              data-testid="center-grab-mash-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                soundEngine.unlock();
                soundEngine.play('grabMash');
                setMashPulseKey((k) => k + 1);
                onGrab();
              }}
              onContextMenu={(e) => e.preventDefault()}
              className="touch-none-select animate-grab-mash w-full min-h-[56px] sm:min-h-[64px] my-1 rounded-xl bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 hover:from-amber-200 hover:to-orange-400 border-2 border-slate-900 text-slate-950 font-display font-bold text-base sm:text-lg tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <Hand className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
              <span>MASH GRAB! [G]</span>
            </button>

            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full bg-rose-200 rounded-full overflow-hidden flex">
                <div
                  className="h-full w-full origin-left bg-emerald-500 transition-transform duration-75"
                  style={{ transform: `scaleX(${myRatioPct / 100})` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono-num font-bold">
                <span className={myMashes >= foeMashes ? 'text-emerald-700' : 'text-rose-600'}>
                  YOU: {myMashes}
                </span>
                <span className="text-slate-400">TUG OF WAR</span>
                <span className="text-slate-700">FOE: {foeMashes}</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* JM SKY AUTO-COMBO "SPAM M1!" PROMPT */}
      {room.phase === 'combat' && myActor?.skyComboPrompt && !myActor.isKO && (
        <div className="fixed top-[26%] left-1/2 -translate-x-1/2 z-35 pointer-events-auto animate-modal-pop">
          <button
            type="button"
            data-testid="spam-m1-prompt"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlock();
              triggerM1(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="touch-none-select animate-grab-mash px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-300 via-yellow-300 to-cyan-300 border-2 border-slate-950 text-slate-950 font-display font-bold text-xl sm:text-3xl tracking-wider shadow-[0_0_24px_rgba(56,189,248,0.8)] flex items-center gap-2.5 cursor-pointer active:scale-95 transition-transform"
          >
            <Swords className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 text-slate-950" />
            <span>SPAM M1!</span>
            <span className="px-2 py-0.5 rounded-lg bg-slate-950 text-amber-300 font-mono-num text-xs">
              J / CLICK
            </span>
          </button>
        </div>
      )}

      {/* CLASH QTE SHOWDOWN OVERLAY */}
      {room.phase === 'combat' && clashInvolvesMe && activeClash && (
        <div className="fixed inset-0 z-40 pointer-events-auto bg-slate-900/45 flex items-center justify-center p-3">
          <div className="w-full max-w-md rounded-2xl bg-white border-2 border-amber-500 p-4 text-center">
            <div className="font-display text-xs uppercase tracking-widest text-amber-700 font-bold">
              Ultimate Intercept · Rock-Paper-Scissors Clash
            </div>
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 mt-0.5">
              CLASH SHOWDOWN!
            </h3>
            <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden my-2.5">
              <div
                className="h-full w-full origin-left bg-amber-500 transition-transform duration-75"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, activeClash.remaining / activeClash.maxTime))})` }}
              />
            </div>

            {myClashChoice ? (
              <div className="py-3 font-display font-bold text-lg text-emerald-700">
                LOCKED IN: {myClashChoice.toUpperCase()} — RESOLVING...
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiSelect');
                    onClashPick(activeClash.id, 'strike');
                  }}
                  className="min-h-[60px] rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-display font-bold p-2 flex flex-col items-center justify-center cursor-pointer active:scale-95 transition"
                >
                  <Swords className="w-5 h-5 mb-0.5" />
                  <span className="text-xs sm:text-sm">STRIKE (J)</span>
                  <span className="text-[9px] text-rose-100">Beats Grab</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiSelect');
                    onClashPick(activeClash.id, 'grab');
                  }}
                  className="min-h-[60px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold p-2 flex flex-col items-center justify-center cursor-pointer active:scale-95 transition"
                >
                  <Hand className="w-5 h-5 mb-0.5" />
                  <span className="text-xs sm:text-sm">GRAB (G)</span>
                  <span className="text-[9px] text-slate-900">Beats Parry</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiSelect');
                    onClashPick(activeClash.id, 'parry');
                  }}
                  className="min-h-[60px] rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-display font-bold p-2 flex flex-col items-center justify-center cursor-pointer active:scale-95 transition"
                >
                  <Shield className="w-5 h-5 mb-0.5" />
                  <span className="text-xs sm:text-sm">PARRY (F)</span>
                  <span className="text-[9px] text-sky-100">Beats Strike</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRE-MATCH 5-4-3-2-1 FIGHT! CUTSCENE BANNER & LINEUP REVEAL */}
      {(room.phase === 'countdown' || (room.phase === 'combat' && snapshot && snapshot.matchTime <= 0.85)) && (() => {
        const step = room.phase === 'countdown' ? computeCountdownStep(room.countdown) : 0;
        const isFightWord = room.phase === 'combat' || step === 0;
        const cdPct = room.phase === 'countdown' ? Math.max(0, Math.min(100, (room.countdown / 5.0) * 100)) : 0;
        return (
          <div
            data-testid="prematch-reveal"
            className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1.5 max-w-[92vw]"
          >
            <div className="px-4 py-2 sm:px-6 sm:py-2.5 rounded-2xl bg-white/95 border-2 border-amber-400 shadow-xs text-center min-w-[230px] sm:min-w-[300px]">
              <div className="text-[9px] sm:text-xs font-bold uppercase tracking-widest text-amber-700">
                {room.isTrainingMode
                  ? 'Training Area · Get Ready'
                  : room.isSoloPractice
                  ? 'Vs. Bot · Arena Introduction'
                  : `Round ${room.roundNumber} · ${MAP_BY_ID[room.mapId].name} · FT${room.winsToWin}`}
              </div>

              {isFightWord ? (
                <div
                  key="fight-word"
                  data-testid="cutscene-countdown-value"
                  className="animate-fight-slam font-display text-4xl sm:text-6xl font-bold tracking-wider text-amber-600 mt-0.5 leading-none"
                >
                  FIGHT!
                </div>
              ) : (
                <div key={`cd-${step}`} className="mt-0.5 flex flex-col items-center">
                  <div
                    data-testid="cutscene-countdown-value"
                    className="animate-countdown-slam font-display font-mono-num text-4xl sm:text-6xl font-bold tracking-tight text-slate-950 leading-none"
                  >
                    {step}
                  </div>
                  <div className="text-[10px] sm:text-xs font-display font-bold uppercase tracking-widest text-slate-500 mt-0.5">
                    {step >= 4
                      ? 'Arena Overview'
                      : step >= 2
                      ? 'Locking Fighters'
                      : 'Prepare for Clash'}
                  </div>
                </div>
              )}

              {room.phase === 'countdown' && (
                <div className="mt-2 h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full w-full origin-left bg-amber-500 transition-transform duration-75"
                    style={{ transform: `scaleX(${cdPct / 100})` }}
                  />
                </div>
              )}
            </div>

            {actors.length > 0 && room.phase === 'countdown' && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {actors.map((a) => {
                  const sp = FIGHTER_BY_ID[a.fighterId];
                  return (
                    <div
                      key={a.playerId}
                      className="px-2 py-0.5 rounded-lg bg-white/95 border border-slate-200 shadow-sm flex items-center gap-1.5 text-[10px] sm:text-[11px]"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: sp.color }}
                      />
                      <span className="font-bold text-slate-900">{a.name}</span>
                      <span
                        className="font-display font-bold"
                        style={{ color: LIGHT_TEXT_BY_FIGHTER[a.fighterId] }}
                      >
                        {sp.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ROUND WIN BROADCAST BANNER + MINI LEADERBOARD (Leaves center 3D hero celebration clearly visible!) */}
      {room.phase === 'roundEnd' && (
        <div
          data-testid="round-end-overlay"
          className="fixed top-2 sm:top-4 left-1/2 -translate-x-1/2 z-40 pointer-events-none w-[94vw] max-w-md"
        >
          <div className="rounded-2xl bg-slate-950/90 backdrop-blur-md border-2 border-amber-400 px-3.5 py-2.5 sm:px-4 sm:py-3 text-white shadow-2xl animate-modal-pop text-center">
            <div className="flex items-center justify-center gap-1.5 text-[10px] font-display font-bold uppercase tracking-widest text-amber-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Round {Math.max(1, room.roundNumber - 1)} Winner</span>
            </div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white mt-0.5 leading-tight truncate">
              {roundWinnerActor
                ? `${roundWinnerActor.name} (${FIGHTER_BY_ID[roundWinnerActor.fighterId].name}) Scores!`
                : roundWinnerPlayer
                ? `${roundWinnerPlayer.name} (${FIGHTER_BY_ID[roundWinnerPlayer.fighterId].name}) Scores!`
                : 'Round Draw'}
            </h2>

            <div className="mt-2 space-y-1 text-left">
              {roundStandings.slice(0, 4).map((entry, idx) => {
                const sp = FIGHTER_BY_ID[entry.fighterId];
                const isRoundWinner = entry.id === room.roundWinnerId;
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1 text-[11px] border ${
                      isRoundWinner
                        ? 'bg-amber-400/20 border-amber-400/80'
                        : 'bg-white/10 border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-num font-black text-amber-300 w-4 shrink-0">
                        #{idx + 1}
                      </span>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: sp.color }}
                      />
                      <span className="font-bold text-white truncate">{entry.name}</span>
                      <span className="text-[10px] text-slate-300 hidden xs:inline">
                        ({sp.name})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono-num">
                      <span className="flex items-center gap-0.5">
                        {Array.from({ length: room.winsToWin }).map((_, pipIdx) => (
                          <span
                            key={pipIdx}
                            className={`w-2 h-2 rounded-full border ${
                              pipIdx < entry.wins
                                ? 'bg-amber-400 border-amber-200'
                                : 'bg-slate-800 border-slate-500'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-bold text-amber-300 text-[10px]">
                        {entry.wins}/{room.winsToWin}W
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-2 text-[10px] sm:text-xs text-sky-300 font-semibold">
              Pick Next Stage in {Math.max(1, Math.ceil(room.countdown))}s · Fighters Locked
            </div>
          </div>
        </div>
      )}

      {/* SPECTATOR NOTICE */}
      {room.phase === 'combat' && myActor?.isKO && (
        <div className="mx-auto bg-white/95 border border-rose-400 rounded-xl px-4 py-2 text-xs font-semibold text-rose-700 shadow-md pointer-events-none">
          {myActor.koCause ? `${KO_CAUSE_LABELS[myActor.koCause]} — ` : ''}Spectating remaining fighters
        </div>
      )}

      {/* VICTORY OVERLAY: Compact Top Banner + Bottom Dock so the 3D Arena Podium, Tie-Brawl & Food Pelting shine center-screen! */}
      {room.phase === 'victory' && (() => {
        const sortedPodiumActors = [...actors]
          .filter((a) => !a.isDummy && !a.isNpcBoss)
          .sort((a, b) => {
            const slotA = podiumStandings.get(a.playerId);
            const slotB = podiumStandings.get(b.playerId);
            const rankA = slotA?.rank ?? 99;
            const rankB = slotB?.rank ?? 99;
            if (rankA !== rankB) return rankA - rankB;
            return b.damageDealt - a.damageDealt;
          });

        return (
          <>
            {/* Top Championship Header (Non-blocking) */}
            <div
              data-testid="victory-header-banner"
              className="fixed top-2 sm:top-3 left-1/2 -translate-x-1/2 z-40 pointer-events-none w-[94vw] max-w-xl"
            >
              <div className="rounded-2xl bg-slate-950/88 backdrop-blur-md border-2 border-amber-400 px-3.5 py-2 sm:px-5 sm:py-2.5 text-center text-white shadow-2xl animate-modal-pop">
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-display font-bold uppercase tracking-widest text-amber-300">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {room.isTrainingMode
                      ? 'Training Complete'
                      : room.isSoloPractice
                      ? `Match Complete · FT${room.winsToWin}`
                      : `Series Champion · First to ${room.winsToWin} Wins`}
                  </span>
                </div>
                <h2 className="font-display text-lg sm:text-3xl font-bold text-white mt-0.5 leading-tight truncate">
                  {winnerActor
                    ? `${winnerActor.name} (${FIGHTER_BY_ID[winnerActor.fighterId].name}) WINS!`
                    : 'SERIES DRAW!'}
                </h2>
                {lastCoinReward && lastCoinReward.total > 0 && (
                  <div
                    data-testid="victory-coin-reward"
                    className="mt-1 inline-flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/70 text-[10px] sm:text-xs font-mono-num font-bold text-amber-200"
                  >
                    <Coins className="w-3 h-3 text-amber-300" />
                    <span>+{lastCoinReward.total} COINS</span>
                    <span className="hidden sm:inline text-amber-100/80">
                      (Base +{lastCoinReward.base}
                      {lastCoinReward.winBonus > 0 ? ` · Win +${lastCoinReward.winBonus}` : ''}
                      {lastCoinReward.koBonus > 0 ? ` · KO +${lastCoinReward.koBonus}` : ''})
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Non-Occluding Podium Summary Dock + Mode Switcher + Rematch */}
            <div
              data-testid="victory-podium-dock"
              className="fixed bottom-1.5 sm:bottom-3 left-1/2 -translate-x-1/2 z-40 pointer-events-auto w-[96vw] max-w-2xl"
            >
              <div className="rounded-2xl bg-white/94 backdrop-blur-md border border-slate-300 p-2 sm:p-3 shadow-2xl space-y-2">
                {/* Expandable Detailed Breakdown */}
                {victoryDetailsOpen && (
                  <div className="space-y-1 max-h-[26dvh] overflow-y-auto pr-0.5 border-b border-slate-200 pb-2">
                    {sortedPodiumActors.map((a) => {
                      const sp = FIGHTER_BY_ID[a.fighterId];
                      const slot = podiumStandings.get(a.playerId);
                      const tagLabel = slot?.isTieBrawl
                        ? `TIE #${slot.rank}!`
                        : slot?.isLastPlace
                        ? 'LAST!'
                        : `#${slot?.rank ?? 1}`;
                      return (
                        <div
                          key={a.playerId}
                          className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono-num text-[9px] font-black shrink-0 ${
                                slot?.rank === 1
                                  ? 'bg-amber-400 text-slate-950'
                                  : slot?.isLastPlace
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-slate-200 text-slate-800'
                              }`}
                            >
                              {tagLabel}
                            </span>
                            <span className="font-bold text-slate-900 truncate">{a.name}</span>
                            <span
                              className="font-display font-bold shrink-0"
                              style={{ color: LIGHT_TEXT_BY_FIGHTER[a.fighterId] }}
                            >
                              {sp.name}
                            </span>
                            {a.isKO && a.koCause && (
                              <span className="hidden sm:inline text-[10px] text-rose-600 font-medium truncate">
                                · {KO_CAUSE_LABELS[a.koCause]}
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-slate-700 flex items-center gap-2 shrink-0 font-bold">
                            {!room.isTrainingMode && (
                              <span className="text-amber-700">
                                {a.wins}/{room.winsToWin}W
                              </span>
                            )}
                            <span>{a.kills}KO</span>
                            <span>{a.parryCount}PRY</span>
                            <span>{a.damageDealt}DMG</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Compact 1-Row Podium Standings Strip */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {sortedPodiumActors.map((a) => {
                    const sp = FIGHTER_BY_ID[a.fighterId];
                    const slot = podiumStandings.get(a.playerId);
                    const badgeText = slot?.isTieBrawl
                      ? 'TIE!'
                      : slot?.isLastPlace
                      ? 'LAST'
                      : slot?.rank === 1
                      ? '1ST'
                      : slot?.rank === 2
                      ? '2ND'
                      : slot?.rank === 3
                      ? '3RD'
                      : `#${slot?.rank ?? '-'}`;
                    return (
                      <div
                        key={a.playerId}
                        className={`shrink-0 rounded-xl border px-2 py-1 flex items-center gap-1.5 text-[10px] sm:text-xs ${
                          slot?.rank === 1
                            ? 'bg-amber-50 border-amber-400'
                            : slot?.isLastPlace
                            ? 'bg-rose-50 border-rose-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span
                          className={`px-1 py-0.2 rounded font-mono-num text-[9px] font-black ${
                            slot?.rank === 1
                              ? 'bg-amber-400 text-slate-950'
                              : slot?.isLastPlace
                              ? 'bg-rose-600 text-white'
                              : slot?.isTieBrawl
                              ? 'bg-purple-600 text-white'
                              : 'bg-slate-800 text-white'
                          }`}
                        >
                          {badgeText}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: sp.color }}
                        />
                        <span className="font-bold text-slate-900 truncate max-w-[76px] sm:max-w-[110px]">
                          {a.name}
                        </span>
                        <span className="font-mono-num text-slate-600 font-bold">
                          {a.wins}W · {a.kills}KO
                        </span>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setVictoryDetailsOpen((v) => !v)}
                    className="ml-auto shrink-0 min-h-[28px] px-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[10px] font-display font-bold text-slate-700 cursor-pointer"
                  >
                    {victoryDetailsOpen ? 'Hide Stats' : 'Stats'}
                  </button>
                </div>

                {/* Host Mode/Rounds Controls + Rematch & Leave */}
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {isHost && !room.isTrainingMode && onSelectMode && (
                    <div className="min-h-[38px] px-2 rounded-xl bg-slate-100 border border-slate-300 flex items-center gap-1 text-[10px] sm:text-xs font-display font-bold text-slate-800 shrink-0">
                      <Swords className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <select
                        aria-label="Next Match Mode"
                        data-testid="victory-mode-select"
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
                  )}

                  {isHost && room.gameMode === 'classic' && !room.isTrainingMode && onSetRounds && (
                    <div
                      data-testid="victory-rounds-selector"
                      className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 border border-slate-300 min-h-[38px] shrink-0"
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
                            className={`min-h-[30px] px-2 rounded-lg text-[10px] font-mono-num font-bold cursor-pointer ${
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
                  )}

                  {isHost && (
                    <button
                      type="button"
                      data-testid="rematch-btn"
                      onClick={() => {
                        soundEngine.unlock();
                        soundEngine.play('transitionWhoosh');
                        onRematch();
                      }}
                      className="flex-1 min-w-[110px] min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-500 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>REMATCH</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="victory-leave-btn"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.play('transitionWhoosh');
                      onLeave();
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-semibold text-xs sm:text-sm cursor-pointer shrink-0"
                  >
                    Leave
                  </button>
                </div>
              </div>
            </div>
          </>
        );
      })()}

      {/* MLBB-STYLE SEPARATED COMBAT CONTROLS: BOTTOM-LEFT JOYSTICK | BOTTOM-CENTER UTILITY ROW | BOTTOM-RIGHT CURVED ARC */}
      {room.phase === 'combat' && myActor && !myActor.isKO && (
        <div
          className={`w-full relative flex items-end justify-between pointer-events-none ${
            isNarrowPortrait || isCompactScreen ? 'pb-0.5' : 'pb-1 sm:pb-2'
          }`}
        >
          {/* Compact Emote Trigger Button (T / Tap) */}
          <button
            type="button"
            data-testid="emote-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              soundEngine.unlock();
              soundEngine.play('uiClick');
              setEmoteWheelMode('tap');
              setHoveredEmoteSlice(null);
              setEmoteWheelOpen((prev) => !prev);
            }}
            onContextMenu={(e) => e.preventDefault()}
            title="Quick Emote Wheel [T]"
            style={
              getCustomStyle('emote', 26) ?? {
                position: 'fixed',
                right: isNarrowPortrait ? 8 : 12,
                top: isNarrowPortrait ? 54 : 60,
                zIndex: 26,
              }
            }
            className={`ui-interactive pointer-events-auto touch-none-select relative rounded-full border-2 border-pink-400 bg-slate-900/90 hover:bg-slate-800 text-pink-300 flex flex-col items-center justify-center shadow-md cursor-pointer ${
              isNarrowPortrait
                ? 'w-[36px] h-[36px]'
                : isCompactScreen
                ? 'w-[44px] h-[44px]'
                : 'w-[48px] h-[48px]'
            }`}
          >
            <span className="hidden lg:inline-block absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-950 text-pink-200 border border-pink-300 font-mono-num text-[7px] font-bold leading-tight shadow-xs">
              T
            </span>
            <Smile className={isNarrowPortrait ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            <span className="text-[7px] font-display font-bold leading-none mt-0.5">EMT</span>
          </button>

          {/* BOTTOM-LEFT: Virtual Movement Joystick (Larger, easier thumb grip on mobile) */}
          <div
            className="pointer-events-auto pl-1 sm:pl-3 origin-bottom-left"
            style={hasCustomHud ? undefined : { transform: `scale(${hudScale})` }}
          >
            <div
              data-testid="movement-joystick"
              onPointerDown={handleJoyDown}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyUp}
              onPointerCancel={handleJoyUp}
              onLostPointerCapture={handleJoyUp}
              onContextMenu={(e) => e.preventDefault()}
              style={getCustomStyle('joystick', 24)}
              className={`touch-none-select relative rounded-full bg-white/90 border-2 border-slate-400 flex items-center justify-center shadow-sm ${
                isNarrowPortrait ? 'w-[74px] h-[74px]' : isCompactScreen ? 'w-[100px] h-[100px]' : 'w-32 h-32 sm:w-36 sm:h-36'
              }`}
            >
              <div
                className={`rounded-full border border-slate-300 pointer-events-none ${
                  isNarrowPortrait ? 'w-6 h-6' : isCompactScreen ? 'w-9 h-9' : 'w-12 h-12'
                }`}
              />
              <div
                ref={joyKnobRef}
                className={`absolute rounded-full bg-amber-400 border-2 border-slate-900 shadow-xs pointer-events-none will-change-transform ${
                  isNarrowPortrait ? 'w-8 h-8' : isCompactScreen ? 'w-11 h-11' : 'w-14 h-14'
                }`}
                style={{
                  transform: 'translate3d(0px, 0px, 0)',
                }}
              />
            </div>
          </div>

          {/* MOBILE CONTEXTUAL DOMAIN EXPANSION POP BUTTON (Only pops cleanly when 100% READY) */}
          {!isGunHavoc && onDomainActivate && (() => {
            const domPct = Math.round(myActor.domainGauge ?? 0);
            const domReady = domPct >= 100 && (!activeDomain || activeDomain.ownerId !== playerId);
            if (!domReady) return null;
            return (
              <div
                className={
                  hasCustomHud
                    ? 'lg:hidden pointer-events-auto'
                    : 'lg:hidden pointer-events-auto fixed bottom-[84px] left-[43%] -translate-x-1/2 z-25 origin-bottom'
                }
                style={
                  hasCustomHud
                    ? getCustomStyle('domain', 28)
                    : { transform: `translateX(-50%) scale(${hudScale})` }
                }
              >
                <button
                  type="button"
                  data-testid="domain-btn-mobile"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    onDomainActivate();
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className="ui-interactive touch-none-select w-[126px] h-[32px] justify-center rounded-full bg-gradient-to-r from-purple-600 via-fuchsia-500 to-amber-400 border-2 border-white text-white font-display font-bold text-[10px] tracking-wider uppercase flex items-center gap-1 shadow-[0_0_20px_rgba(168,85,247,0.85)] animate-ready-glow cursor-pointer whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>DOMAIN READY</span>
                </button>
              </div>
            );
          })()}

          {/* BOTTOM-CENTER: Clean Core Utility Row on Mobile (Dash, Guard, Grab, Jump + Equipped Item only), Full Desktop Bar on >= lg */}
          <div
            data-testid="utility-bar"
            className={
              hasCustomHud
                ? 'pointer-events-auto'
                : `pointer-events-auto fixed bottom-1.5 sm:bottom-3 z-20 flex items-center origin-bottom ${
                    isNarrowPortrait
                      ? 'left-[43%] flex-wrap justify-center max-w-[138px] gap-1'
                      : isCompactScreen
                      ? 'left-[43%] gap-1.5'
                      : 'left-1/2 gap-2.5'
                  }`
            }
            style={hasCustomHud ? undefined : { transform: `translateX(-50%) scale(${hudScale})` }}
          >
            {/* Dash [Q] */}
            <button
              type="button"
              data-testid="dash-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                soundEngine.unlock();
                onDash();
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={getCustomStyle('dash', 26)}
              className={`ui-interactive touch-none-select relative rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-sm ${
                isNarrowPortrait ? 'w-[38px] h-[38px]' : isCompactScreen ? 'w-[50px] h-[50px]' : 'w-14 h-14'
              } ${
                (myActor.dashCooldown ?? 0) <= 0.05 && myActor.stamina >= 14
                  ? 'bg-sky-500 border-sky-700 text-white'
                  : 'bg-slate-100/95 border-slate-300 text-slate-400 opacity-90'
              }`}
            >
              <span
                data-testid="keybind-Q"
                className="hidden lg:inline-block absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[8px] font-bold leading-tight shadow-xs"
              >
                Q
              </span>
              <Wind className={isNarrowPortrait ? 'w-4 h-4' : 'w-4 h-4 sm:w-5 sm:h-5'} />
              <span className="text-[8px] font-display font-bold leading-none mt-0.5">DASH</span>
              {(myActor.dashCooldown ?? 0) > 0.05 && (
                <span className="absolute inset-0 rounded-full bg-white/85 flex items-center justify-center font-mono-num text-xs font-bold text-sky-700">
                  {myActor.dashCooldown.toFixed(1)}
                </span>
              )}
            </button>

            {/* Guard / Parry [F] */}
            <button
              type="button"
              data-testid="guard-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                if (blockPointerId.current !== null) return;
                soundEngine.unlock();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore synthetic pointer
                }
                blockPointerId.current = e.pointerId;
                onBlockHoldChange(true);
                onCastAbility(1);
              }}
              onPointerUp={(e) => {
                if (blockPointerId.current === e.pointerId) {
                  blockPointerId.current = null;
                  onBlockHoldChange(false);
                }
              }}
              onPointerCancel={(e) => {
                if (blockPointerId.current === e.pointerId) {
                  blockPointerId.current = null;
                  onBlockHoldChange(false);
                }
              }}
              onLostPointerCapture={(e) => {
                if (blockPointerId.current === e.pointerId) {
                  blockPointerId.current = null;
                  onBlockHoldChange(false);
                }
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={getCustomStyle('guard', 26)}
              className={`ui-interactive touch-none-select relative rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-sm ${
                isNarrowPortrait ? 'w-[38px] h-[38px]' : isCompactScreen ? 'w-[50px] h-[50px]' : 'w-14 h-14'
              } ${
                myActor.parryWindow
                  ? 'bg-amber-400 border-amber-700 text-slate-950'
                  : myActor.shieldActive
                  ? 'bg-sky-500 border-sky-700 text-white'
                  : 'bg-white/95 border-sky-500 text-sky-900'
              }`}
            >
              <span
                data-testid="keybind-F"
                className="hidden lg:inline-block absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[8px] font-bold leading-tight shadow-xs"
              >
                F
              </span>
              <Shield className={isNarrowPortrait ? 'w-4 h-4' : 'w-4 h-4 sm:w-5 sm:h-5'} />
              <span className="text-[8px] font-display font-bold leading-none mt-0.5">
                {myActor.parryWindow ? 'PARRY' : 'GUARD'}
              </span>
            </button>

            {/* Grab / Headlock Mash [G] */}
            <button
              type="button"
              data-testid="grab-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                soundEngine.unlock();
                onGrab();
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={getCustomStyle('grab', 26)}
              className={`ui-interactive touch-none-select relative rounded-full border-2 flex flex-col items-center justify-center cursor-pointer shadow-sm ${
                isNarrowPortrait ? 'w-[38px] h-[38px]' : isCompactScreen ? 'w-[50px] h-[50px]' : 'w-14 h-14'
              } ${
                headlockInvolvesMe
                  ? 'bg-amber-400 border-slate-900 text-slate-950'
                  : myActor.grabCooldown <= 0.05 && myActor.stamina >= 18
                  ? 'bg-orange-500 border-orange-700 text-white'
                  : 'bg-slate-100/95 border-slate-300 text-slate-400 opacity-90'
              }`}
            >
              <span
                data-testid="keybind-G"
                className="hidden lg:inline-block absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[8px] font-bold leading-tight shadow-xs"
              >
                G
              </span>
              <Hand className={isNarrowPortrait ? 'w-4 h-4' : 'w-4 h-4 sm:w-5 sm:h-5'} />
              <span className="text-[8px] font-display font-bold leading-none mt-0.5">
                {headlockInvolvesMe ? 'MASH' : 'GRAB'}
              </span>
              {!headlockInvolvesMe && myActor.grabCooldown > 0.05 && (
                <span className="absolute inset-0 rounded-full bg-white/85 flex items-center justify-center font-mono-num text-xs font-bold text-orange-700">
                  {myActor.grabCooldown.toFixed(1)}
                </span>
              )}
            </button>

            {/* Jump [SPC] */}
            <button
              type="button"
              data-testid="jump-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                soundEngine.unlock();
                jumpPointerId.current = e.pointerId;
                onJump();
              }}
              onPointerUp={(e) => {
                if (jumpPointerId.current === e.pointerId) {
                  jumpPointerId.current = null;
                }
              }}
              onPointerCancel={(e) => {
                if (jumpPointerId.current === e.pointerId) {
                  jumpPointerId.current = null;
                }
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={getCustomStyle('jump', 26)}
              className={`ui-interactive touch-none-select relative rounded-full border-2 flex flex-col items-center justify-center shadow-sm cursor-pointer bg-emerald-500 hover:bg-emerald-400 border-emerald-700 text-white ${
                isNarrowPortrait ? 'w-[38px] h-[38px]' : isCompactScreen ? 'w-[50px] h-[50px]' : 'w-14 h-14'
              }`}
            >
              <span className="hidden lg:inline-block absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[7px] font-bold leading-tight shadow-xs">
                SPC
              </span>
              <ArrowUp className={isNarrowPortrait ? 'w-4 h-4' : 'w-5 h-5'} />
              <span className="text-[8px] font-display font-bold leading-none mt-0.5">JUMP</span>
            </button>

            {/* Tactical Item Slot [E]: Hidden on mobile unless holding an item! */}
            {(() => {
              const held = myActor.heldItem ?? null;
              const itemSpec = held ? TACTICAL_ITEMS_BY_KIND[held] : null;
              const itemCd = Math.max(0, myActor.itemCooldown ?? 0);
              const itemOnCd = itemCd > 0.05;
              const ItemIcon =
                held === 'shock_grenade' || held === 'frag_bomb'
                  ? Bomb
                  : held === 'cryo_capsule'
                  ? Snowflake
                  : held === 'gravity_vortex'
                  ? Orbit
                  : held === 'crimson_elixir'
                  ? Flame
                  : held === 'gale_boots' || held === 'smoke_bomb'
                  ? Wind
                  : held === 'aegis_shard'
                  ? ShieldCheck
                  : held === 'zombie_summoner'
                  ? Skull
                  : held === 'flashbang'
                  ? Zap
                  : Package;
              return (
                <button
                  type="button"
                  data-testid="item-slot-btn"
                  title={
                    itemSpec
                      ? `${itemSpec.name} [E]${itemOnCd ? ` (${itemCd.toFixed(1)}s CD)` : ''} — ${itemSpec.description}`
                      : 'Tactical Item Slot [E] — Collect map items'
                  }
                  onPointerDown={handleItemPointerDown}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) => handleItemPointerUp(e, false)}
                  onPointerCancel={(e) => handleItemPointerUp(e, true)}
                  onLostPointerCapture={(e) => handleItemPointerUp(e, true)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`${
                    itemSpec ? 'flex' : 'hidden lg:flex'
                  } ui-interactive touch-none-select relative rounded-full border-2 flex-col items-center justify-center shadow-sm ${
                    isNarrowPortrait ? 'w-[38px] h-[38px]' : isCompactScreen ? 'w-[50px] h-[50px]' : 'w-14 h-14'
                  } ${
                    itemSpec && !itemOnCd
                      ? 'bg-slate-900 text-white cursor-pointer animate-ready-glow'
                      : itemSpec && itemOnCd
                      ? 'bg-slate-950 text-slate-300 cursor-not-allowed opacity-90'
                      : 'bg-slate-100/90 border-slate-300 text-slate-400 opacity-85 cursor-default'
                  }`}
                  style={{
                    ...(itemSpec
                      ? { borderColor: itemOnCd ? '#475569' : `#${itemSpec.colorHex.toString(16).padStart(6, '0')}` }
                      : {}),
                    ...(getCustomStyle('item', 26) ?? {}),
                  }}
                >
                  <span
                    data-testid="keybind-E"
                    className="hidden lg:inline-block absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-900 text-amber-300 border border-white font-mono-num text-[8px] font-bold leading-tight shadow-xs z-10"
                  >
                    E
                  </span>
                  <ItemIcon className={isNarrowPortrait ? 'w-4 h-4' : 'w-4 h-4 sm:w-5 sm:h-5'} />
                  <span className="text-[7px] sm:text-[8px] font-bold leading-none mt-0.5 max-w-[46px] truncate">
                    {itemOnCd ? `${Math.ceil(itemCd)}s` : itemSpec ? itemSpec.shortLabel : 'ITEM'}
                  </span>
                  {itemOnCd && (
                    <span className="absolute inset-0 rounded-full bg-slate-950/60 flex items-center justify-center font-mono-num text-[11px] font-black text-emerald-300 pointer-events-none">
                      {itemCd.toFixed(0)}s
                    </span>
                  )}
                </button>
              );
            })()}

            {/* Dedicated JM Sky Flight Toggle [R] — Disabled in Gun Supply Havoc */}
            {!isGunHavoc && myActor.fighterId === 'jm' && (
              <button
                type="button"
                data-testid="fly-btn"
                onPointerDown={(e) => {
                  e.preventDefault();
                  soundEngine.unlock();
                  onToggleFlight();
                }}
                onContextMenu={(e) => e.preventDefault()}
                style={getCustomStyle('fly', 26)}
                className={`hidden lg:flex ui-interactive touch-none-select relative rounded-full border-2 flex-col items-center justify-center shadow-xs cursor-pointer w-14 h-14 ${
                  myActor.isFlying
                    ? 'bg-yellow-300 border-amber-700 text-slate-950 ring-2 ring-amber-300'
                    : (myActor.flightCooldown ?? 0) <= 0.05
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-600 text-slate-950'
                    : 'bg-slate-100/95 border-slate-300 text-slate-400 opacity-90'
                }`}
              >
                <span
                  data-testid="keybind-R-fly"
                  className="absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[8px] font-bold leading-tight shadow-xs"
                >
                  R
                </span>
                <Feather className="w-4 h-4" />
                <span className="text-[8px] font-bold leading-none mt-0.5">
                  {myActor.isFlying ? `${(myActor.flightRemaining ?? 0).toFixed(1)}s` : 'FLY'}
                </span>
                {!myActor.isFlying && (myActor.flightCooldown ?? 0) > 0.05 && (
                  <span className="absolute inset-0 rounded-full bg-white/85 flex items-center justify-center font-mono-num text-[10px] font-bold text-amber-800">
                    {(myActor.flightCooldown ?? 0).toFixed(1)}
                  </span>
                )}
              </button>
            )}

            {/* Desktop Domain Expansion Button [V] */}
            {!isGunHavoc && onDomainActivate && (() => {
              const domPct = Math.round(myActor.domainGauge ?? 0);
              const domReady = domPct >= 100 && (!activeDomain || activeDomain.ownerId !== playerId);
              const domSpec = DOMAIN_CONFIGS[myActor.fighterId];
              const domPal = resolveSkinVfxPalette(myActor.fighterId, myActor.skinId);
              const domCustomStyle = getCustomStyle('domain', 28);
              const domStyle: React.CSSProperties = {
                ...domCustomStyle,
                ...(domReady
                  ? {
                      backgroundImage: `linear-gradient(135deg, ${domPal.primaryCss}, ${domPal.secondaryCss})`,
                      borderColor: '#ffffff',
                      boxShadow: `0 0 18px ${domPal.primaryCss}88`,
                    }
                  : {
                      borderColor: `${domPal.primaryCss}99`,
                    }),
              };
              return (
                <button
                  type="button"
                  data-testid="domain-btn"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    soundEngine.unlock();
                    if (domainClashInvolvesMe) {
                      soundEngine.play('mashTick');
                      onDomainClashMashRef.current?.();
                    } else {
                      onDomainActivate();
                    }
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  title={`Domain Expansion: ${domSpec.domainName} (${domPct}%)`}
                  style={domStyle}
                  className={`hidden lg:flex ui-interactive touch-none-select relative rounded-full border-2 flex-col items-center justify-center shadow-xs cursor-pointer w-14 h-14 ${
                    domReady
                      ? 'text-white animate-ready-glow'
                      : 'bg-slate-900/90 text-white/90'
                  }`}
                >
                  <span
                    data-testid="keybind-V"
                    className="absolute -top-1 -left-1 px-1 py-0.2 rounded-md bg-slate-950 text-white border font-mono-num text-[8px] font-bold leading-tight shadow-xs"
                    style={{ borderColor: domPal.primaryCss }}
                  >
                    V
                  </span>
                  <Crown className="w-4 h-4" />
                  <span className="text-[8px] font-bold leading-none mt-0.5 font-mono-num">
                    {domReady ? 'DOM' : `${domPct}%`}
                  </span>
                </button>
              );
            })()}
          </div>

          {/* BOTTOM-RIGHT: Bigger Mobile Primary M1 Anchor + Spacious Curved MOBA Skill Arc */}
          <div
            data-testid="moba-skill-arc"
            className={
              hasCustomHud
                ? 'pointer-events-auto'
                : `pointer-events-auto relative shrink-0 origin-bottom-right ${
                    isNarrowPortrait || isCompactScreen ? 'mr-0' : 'mr-2 lg:mr-3'
                  } ${
                    isNarrowPortrait
                      ? 'w-[138px] h-[142px]'
                      : isCompactScreen
                      ? 'w-[182px] h-[174px]'
                      : 'w-[224px] h-[206px]'
                  }`
            }
            style={hasCustomHud ? undefined : { transform: `scale(${hudScale})` }}
          >
            {/* Mobile JM Sky Flight Docked Cleanly Above Ult Skill */}
            {!isGunHavoc && myActor.fighterId === 'jm' && (
              <button
                type="button"
                data-testid="fly-btn-mobile"
                onPointerDown={(e) => {
                  e.preventDefault();
                  soundEngine.unlock();
                  onToggleFlight();
                }}
                onContextMenu={(e) => e.preventDefault()}
                style={
                  getCustomStyle('fly', 26) ??
                  (isNarrowPortrait ? { right: 0, bottom: 126 } : { right: 2, bottom: 152 })
                }
                className={`lg:hidden ui-interactive touch-none-select absolute rounded-full border-2 flex flex-col items-center justify-center shadow-sm cursor-pointer ${
                  isNarrowPortrait ? 'w-[42px] h-[42px]' : 'w-[48px] h-[48px]'
                } ${
                  myActor.isFlying
                    ? 'bg-yellow-300 border-amber-700 text-slate-950 ring-2 ring-amber-300'
                    : (myActor.flightCooldown ?? 0) <= 0.05
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-600 text-slate-950'
                    : 'bg-slate-100/95 border-slate-300 text-slate-400 opacity-90'
                }`}
              >
                <Feather className="w-4 h-4" />
                <span className="text-[7px] font-display font-bold leading-none mt-0.5">
                  {myActor.isFlying ? `${(myActor.flightRemaining ?? 0).toFixed(1)}s` : 'FLY'}
                </span>
                {!myActor.isFlying && (myActor.flightCooldown ?? 0) > 0.05 && (
                  <span className="absolute inset-0 rounded-full bg-white/85 flex items-center justify-center font-mono-num text-[10px] font-bold text-amber-800">
                    {(myActor.flightCooldown ?? 0).toFixed(1)}
                  </span>
                )}
              </button>
            )}

            {/* Floating Hold-Drag Aim Wheel */}
            {aimOverlay && (
              <div
                className="fixed z-40 pointer-events-none"
                style={{ left: aimOverlay.cx - 56, top: aimOverlay.cy - 56, width: 112, height: 112 }}
              >
                <div
                  className={`w-full h-full rounded-full border-2 flex items-center justify-center ${
                    aimOverlay.cancelled
                      ? 'bg-rose-100/80 border-rose-500'
                      : 'bg-white/80 border-sky-500'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-full border text-[7px] font-bold flex items-center justify-center ${
                      aimOverlay.cancelled
                        ? 'border-rose-500 text-rose-700 bg-rose-200/80'
                        : 'border-slate-400 text-slate-600'
                    }`}
                  >
                    ✕
                  </div>
                  <div
                    ref={aimKnobRef}
                    className={`absolute w-8 h-8 rounded-full border-2 border-white shadow-xs ${
                      aimOverlay.cancelled ? 'bg-rose-500' : 'bg-sky-500'
                    }`}
                  />
                </div>
                <div
                  className={`text-center text-[9px] font-display font-bold mt-1 px-1.5 py-0.5 rounded bg-white border shadow-xs whitespace-nowrap ${
                    aimOverlay.cancelled
                      ? 'text-rose-700 border-rose-400'
                      : 'text-sky-700 border-sky-400'
                  }`}
                >
                  {aimOverlay.cancelled ? 'RELEASE TO CANCEL' : `AIM: ${aimOverlay.label.toUpperCase()}`}
                </div>
              </div>
            )}

            {/* Secret Jtinsullen JM Ability: Solar Meteor (above Ult) */}
            {showSecretSolar && (() => {
              const ab = JM_SECRET_ABILITY;
              const cd = myActor.cooldowns[5] ?? 0;
              const notEnoughMana = myActor.mana < ab.manaCost;
              const notEnoughStamina = myActor.stamina < ab.staminaCost;
              const ready = !domainClashInvolvesMe && cd <= 0.05 && !notEnoughMana && !notEnoughStamina;
              return (
                <button
                  type="button"
                  disabled={domainClashInvolvesMe}
                  onPointerDown={(e) => handleAbilityPointerDown(5, e)}
                  onPointerMove={handleAbilityPointerMove}
                  onPointerUp={(e) => handleAbilityPointerUp(e, false)}
                  onPointerCancel={(e) => handleAbilityPointerUp(e, true)}
                  onLostPointerCapture={(e) => handleAbilityPointerUp(e, true)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`ui-interactive touch-none-select absolute right-0 -top-9 rounded-full border-2 flex items-center gap-1 px-2.5 py-1 shadow-xs ${
                    domainClashInvolvesMe
                      ? 'bg-slate-200 border-slate-400 text-slate-500 opacity-45 cursor-not-allowed'
                      : ready
                      ? 'bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-400 border-slate-900 text-slate-950 cursor-pointer'
                      : 'bg-white/90 border-slate-300 text-slate-400 opacity-85 cursor-pointer'
                  }`}
                >
                  <span className="hidden lg:inline px-1 rounded bg-slate-900 text-white font-mono-num text-[8px] font-bold">
                    O
                  </span>
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span className="text-[9px] font-display font-bold uppercase whitespace-nowrap">
                    {domainClashInvolvesMe ? 'LOCKED' : cd > 0.05 ? `${cd.toFixed(1)}s` : 'METEOR'}
                  </span>
                </button>
              );
            })()}

            {/* Curved Arc Skills: Hidden completely in Gun Supply Havoc */}
            {!isGunHavoc && ([2, 3, 4] as const).map((slot) => {
              const ab = getAbilitySpec(myActor.fighterId, slot, myActor.awakened);
              const keyBadge = slot === 2 ? '1' : slot === 3 ? '2' : '3';
              const cd = myActor.cooldowns[slot] ?? 0;
              const cdPct = Math.min(100, Math.max(0, (cd / Math.max(0.5, ab.cooldown)) * 100));
              const isStage2 = slot === 3 && myActor.stage2Slot === 3 && (myActor.stage2Timer ?? 0) > 0;
              const isKhenUltRecast =
                slot === 4 && myActor.fighterId === 'khen' && (myActor.khenUltRecastRemaining ?? 0) > 0.05;
              const isSilenced = (myActor.silencedTimer ?? 0) > 0.05;
              const effectiveManaCost = isStage2 || isKhenUltRecast
                ? 0
                : slot === 3 && myActor.counterFlowActive
                ? Math.floor(ab.manaCost * 0.5)
                : ab.manaCost;
              const effectiveStamCost =
                myActor.awakened || isKhenUltRecast ? 0 : isStage2 ? 10 : ab.staminaCost;
              const notEnoughMana = myActor.mana < effectiveManaCost;
              const notEnoughStamina = myActor.stamina < effectiveStamCost;
              const lockedByClash = domainClashInvolvesMe;
              const ready = !lockedByClash && cd <= 0.05 && !notEnoughMana && !notEnoughStamina && !isSilenced;
              const icon =
                slot === 2 ? (
                  <Zap className={isNarrowPortrait ? 'w-4 h-4' : 'w-5 h-5'} />
                ) : slot === 3 ? (
                  <Sparkles className={isNarrowPortrait ? 'w-4 h-4' : 'w-5 h-5'} />
                ) : (
                  <Trophy className={isNarrowPortrait ? 'w-4 h-4' : 'w-5 h-5'} />
                );
              const isJmCounterSkill =
                myActor.fighterId === 'jm' && myActor.counterFlowActive && (slot === 3 || slot === 4);
              const shortWord = isStage2
                ? myActor.stage2Label || 'STAGE 2'
                : isKhenUltRecast
                ? 'DASH 2'
                : ab.name.split(' ')[0];

              // Spacious curved arc offsets around bottom-right M1 circle (hug right edge cleanly on mobile)
              const posStyle: React.CSSProperties = isNarrowPortrait
                ? slot === 2
                  ? { right: 70, bottom: 2 }
                  : slot === 3
                  ? { right: 56, bottom: 58 }
                  : { right: 0, bottom: 72 }
                : isCompactScreen
                ? slot === 2
                  ? { right: 86, bottom: 4 }
                  : slot === 3
                  ? { right: 68, bottom: 72 }
                  : { right: 0, bottom: 88 }
                : slot === 2
                ? { right: 118, bottom: 10 }
                : slot === 3
                ? { right: 94, bottom: 88 }
                : { right: 10, bottom: 114 };

              const hudControlId: HudControlId =
                slot === 2 ? 'skill1' : slot === 3 ? 'skill2' : 'skill3';

              return (
                <button
                  key={slot}
                  type="button"
                  data-testid={`skill-btn-${slot}`}
                  disabled={lockedByClash}
                  style={getCustomStyle(hudControlId, 26) ?? posStyle}
                  onPointerDown={(e) => handleAbilityPointerDown(slot, e)}
                  onPointerMove={handleAbilityPointerMove}
                  onPointerUp={(e) => handleAbilityPointerUp(e, false)}
                  onPointerCancel={(e) => handleAbilityPointerUp(e, true)}
                  onLostPointerCapture={(e) => handleAbilityPointerUp(e, true)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`ui-interactive touch-none-select absolute rounded-full border-2 flex flex-col items-center justify-center shadow-sm ${
                    isNarrowPortrait
                      ? 'w-[48px] h-[48px]'
                      : isCompactScreen
                      ? 'w-[58px] h-[58px]'
                      : 'w-[68px] h-[68px]'
                  } ${
                    lockedByClash
                      ? 'bg-slate-200 border-slate-400 text-slate-500 opacity-45 cursor-not-allowed'
                      : isKhenUltRecast && ready
                      ? 'bg-gradient-to-br from-fuchsia-500 via-purple-500 to-amber-300 border-white text-white ring-2 ring-fuchsia-200 animate-ready-glow cursor-pointer'
                      : isStage2 && ready
                      ? 'bg-emerald-500 border-emerald-700 text-white ring-2 ring-emerald-200 cursor-pointer'
                      : ready
                      ? slot === 4
                        ? `bg-amber-400 border-amber-600 text-slate-950 cursor-pointer ${
                            isJmCounterSkill ? 'animate-counter-flow-glow' : 'animate-ready-glow'
                          }`
                        : myActor.awakened
                        ? 'bg-gradient-to-b from-amber-50 to-sky-100 border-amber-400 text-slate-950 cursor-pointer'
                        : isJmCounterSkill
                        ? 'bg-amber-50 border-amber-500 text-amber-950 animate-counter-flow-glow cursor-pointer'
                        : 'bg-white/95 border-amber-500 text-slate-900 cursor-pointer'
                      : 'bg-slate-100/95 border-slate-300 text-slate-400 opacity-85 brightness-90 cursor-pointer'
                  }`}
                >
                  <span
                    data-testid={`keybind-${keyBadge}`}
                    className="hidden lg:inline-block absolute -top-1 -left-1 px-1.5 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[8px] font-bold leading-tight shadow-xs"
                  >
                    {keyBadge}
                  </span>
                  {icon}
                  <span className="text-[8px] sm:text-[9px] font-display font-bold leading-none mt-0.5 max-w-[54px] truncate">
                    {lockedByClash ? 'LOCKED' : shortWord}
                  </span>
                  {!lockedByClash && isKhenUltRecast && (
                    <span className="text-[7px] font-mono-num font-bold leading-none text-amber-100">
                      {(myActor.khenUltRecastRemaining ?? 0).toFixed(1)}s
                    </span>
                  )}
                  {!lockedByClash && cd > 0.05 && (
                    <span
                      className="absolute inset-0 rounded-full overflow-hidden flex items-center justify-center"
                      style={{
                        background: `conic-gradient(rgba(15,23,42,0.72) ${cdPct * 3.6}deg, rgba(255,255,255,0.82) ${cdPct * 3.6}deg)`,
                      }}
                    >
                      <span className="relative font-mono-num text-xs sm:text-sm font-bold text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {cd.toFixed(1)}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}

            {/* Awakened Skill 4 (Slot 6, Key 4 for JM / R for others) */}
            {!isGunHavoc && myActor.awakened && (() => {
              const ab4 = getAbilitySpec(myActor.fighterId, 6, true);
              const isJmAirBarrage = myActor.fighterId === 'jm' && myActor.isFlying;
              const cd = myActor.cooldowns[6] ?? 0;
              const cdPct = Math.min(100, Math.max(0, (cd / Math.max(0.5, ab4.cooldown)) * 100));
              const isSilenced = (myActor.silencedTimer ?? 0) > 0.05;
              const notEnoughMana = myActor.mana < ab4.manaCost;
              const lockedByClash = domainClashInvolvesMe;
              const ready = !lockedByClash && cd <= 0.05 && !notEnoughMana && !isSilenced;
              const posStyle4: React.CSSProperties = isNarrowPortrait
                ? { right: 106, bottom: 54 }
                : isCompactScreen
                ? { right: 136, bottom: 66 }
                : { right: 174, bottom: 86 };

              return (
                <button
                  key="skill-6-awakened"
                  type="button"
                  data-testid="skill-btn-6"
                  disabled={lockedByClash}
                  style={getCustomStyle('awakened4', 26) ?? posStyle4}
                  onPointerDown={(e) => handleAbilityPointerDown(6, e)}
                  onPointerMove={handleAbilityPointerMove}
                  onPointerUp={(e) => handleAbilityPointerUp(e, false)}
                  onPointerCancel={(e) => handleAbilityPointerUp(e, true)}
                  onLostPointerCapture={(e) => handleAbilityPointerUp(e, true)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`animate-skill4-enter ui-interactive touch-none-select absolute rounded-full border-2 flex flex-col items-center justify-center shadow-sm ${
                    isNarrowPortrait
                      ? 'w-[48px] h-[48px]'
                      : isCompactScreen
                      ? 'w-[58px] h-[58px]'
                      : 'w-[70px] h-[70px]'
                  } ${
                    lockedByClash
                      ? 'bg-slate-200 border-slate-400 text-slate-500 opacity-45 cursor-not-allowed'
                      : ready
                      ? isJmAirBarrage
                        ? 'bg-gradient-to-br from-cyan-300 via-sky-400 to-amber-300 border-white text-slate-950 animate-ready-glow cursor-pointer'
                        : 'bg-gradient-to-br from-amber-300 via-yellow-400 to-cyan-300 border-white text-slate-950 animate-ready-glow cursor-pointer'
                      : 'bg-slate-200/95 border-slate-400 text-slate-500 opacity-85 brightness-90 cursor-pointer'
                  }`}
                >
                  <span
                    data-testid="keybind-R"
                    className="hidden lg:inline-block absolute -top-1 -left-1 px-1.5 py-0.2 rounded-md bg-slate-950 text-amber-300 border border-amber-300 font-mono-num text-[8px] font-bold leading-tight shadow-xs"
                  >
                    {myActor.fighterId === 'jm' ? '4' : 'R'}
                  </span>
                  {isJmAirBarrage ? (
                    <Wind className="w-5 h-5" />
                  ) : (
                    <Flame className="w-5 h-5" />
                  )}
                  <span className="text-[8px] sm:text-[9px] font-display font-bold leading-none mt-0.5 max-w-[54px] truncate uppercase">
                    {lockedByClash ? 'LOCKED' : isJmAirBarrage ? 'BARRAGE' : ab4.name.split(' ')[0]}
                  </span>
                  {isJmAirBarrage && !lockedByClash && !isNarrowPortrait && (
                    <span className="hidden lg:inline text-[7px] font-mono-num font-bold leading-none text-slate-900">
                      AIR MG
                    </span>
                  )}
                  {!lockedByClash && cd > 0.05 && (
                    <span
                      className="absolute inset-0 rounded-full overflow-hidden flex items-center justify-center"
                      style={{
                        background: `conic-gradient(rgba(15,23,42,0.78) ${cdPct * 3.6}deg, rgba(255,255,255,0.8) ${cdPct * 3.6}deg)`,
                      }}
                    >
                      <span className="relative font-mono-num text-xs sm:text-sm font-bold text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {cd.toFixed(1)}
                      </span>
                    </span>
                  )}
                </button>
              );
            })()}

            {/* Ascended Skin Secret Ability (Slot 7, Key 5) */}
            {showAscendedAbility && (() => {
              const ab7 = ASCENDED_ABILITIES[myActor.fighterId];
              const isKhenCloneSwap =
                myActor.fighterId === 'khen' && Boolean(myActor.ascendedCloneAlive);
              const isCooldownPaused = Boolean(myActor.ascendedCooldownPaused);
              const cd = myActor.cooldowns[7] ?? 0;
              const cdPct = Math.min(100, Math.max(0, (cd / Math.max(0.5, ab7.cooldown)) * 100));
              const isSilenced = (myActor.silencedTimer ?? 0) > 0.05;
              const effectiveMana = isKhenCloneSwap ? 0 : ab7.manaCost;
              const effectiveStam = isKhenCloneSwap ? 0 : myActor.awakened ? 0 : ab7.staminaCost;
              const notEnoughMana = myActor.mana < effectiveMana;
              const notEnoughStamina = myActor.stamina < effectiveStam;
              const lockedByClash = domainClashInvolvesMe;
              const ready =
                !lockedByClash &&
                (isKhenCloneSwap || cd <= 0.05) &&
                !notEnoughMana &&
                !notEnoughStamina &&
                !isSilenced;
              const posStyle7: React.CSSProperties = isNarrowPortrait
                ? { right: 54, bottom: 114 }
                : isCompactScreen
                ? { right: 64, bottom: 138 }
                : { right: 88, bottom: 164 };
              const shortWord = isKhenCloneSwap ? 'SWAP' : isCooldownPaused ? 'ACTIVE' : ab7.name.split(' ')[0];

              return (
                <button
                  key="skill-7-ascended"
                  type="button"
                  data-testid="skill-btn-7"
                  title={`${ab7.name} [5] — ${ab7.shortDesc}`}
                  disabled={lockedByClash}
                  style={getCustomStyle('secret5', 26) ?? posStyle7}
                  onPointerDown={(e) => handleAbilityPointerDown(7, e)}
                  onPointerMove={handleAbilityPointerMove}
                  onPointerUp={(e) => handleAbilityPointerUp(e, false)}
                  onPointerCancel={(e) => handleAbilityPointerUp(e, true)}
                  onLostPointerCapture={(e) => handleAbilityPointerUp(e, true)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`ui-interactive touch-none-select absolute rounded-full border-2 flex flex-col items-center justify-center shadow-sm ${
                    isNarrowPortrait
                      ? 'w-[46px] h-[46px]'
                      : isCompactScreen
                      ? 'w-[54px] h-[54px]'
                      : 'w-[64px] h-[64px]'
                  } ${
                    lockedByClash
                      ? 'bg-slate-200 border-slate-400 text-slate-500 opacity-45 cursor-not-allowed'
                      : isKhenCloneSwap && ready
                      ? 'bg-gradient-to-br from-fuchsia-500 via-purple-500 to-amber-300 border-white text-white ring-2 ring-fuchsia-300 animate-ready-glow cursor-pointer'
                      : isCooldownPaused
                      ? 'bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-400 border-amber-700 text-slate-950 ring-2 ring-amber-200 cursor-pointer'
                      : ready
                      ? 'bg-gradient-to-br from-amber-300 via-yellow-400 to-rose-400 border-slate-900 text-slate-950 animate-ready-glow cursor-pointer'
                      : 'bg-slate-100/95 border-amber-300 text-slate-400 opacity-85 brightness-90 cursor-pointer'
                  }`}
                >
                  <span
                    data-testid="keybind-5"
                    className="hidden lg:inline-block absolute -top-1 -left-1 px-1.5 py-0.2 rounded-md bg-slate-950 text-amber-300 border border-amber-300 font-mono-num text-[8px] font-bold leading-tight shadow-xs"
                  >
                    5
                  </span>
                  <Crown className={isNarrowPortrait ? 'w-3.5 h-3.5' : 'w-4 h-4 sm:w-5 sm:h-5'} />
                  <span className="text-[8px] sm:text-[9px] font-display font-bold leading-none mt-0.5 max-w-[44px] sm:max-w-[54px] truncate uppercase">
                    {lockedByClash ? 'LOCKED' : shortWord}
                  </span>
                  {!lockedByClash && isCooldownPaused && (
                    <span className="text-[7px] font-mono-num font-bold leading-none text-amber-950">
                      HOLD {Math.ceil(cd)}s
                    </span>
                  )}
                  {!lockedByClash && !isCooldownPaused && !isKhenCloneSwap && cd > 0.05 && (
                    <span
                      className="absolute inset-0 rounded-full overflow-hidden flex items-center justify-center"
                      style={{
                        background: `conic-gradient(rgba(15,23,42,0.75) ${cdPct * 3.6}deg, rgba(255,255,255,0.82) ${cdPct * 3.6}deg)`,
                      }}
                    >
                      <span className="relative font-mono-num text-xs sm:text-sm font-bold text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                        {cd.toFixed(1)}
                      </span>
                    </span>
                  )}
                </button>
              );
            })()}

            {/* Corner-Anchored Large Circular Primary M1 Attack Button */}
            <button
              type="button"
              data-testid="m1-attack-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                soundEngine.unlock();
                attackPointerId.current = e.pointerId;
                const isRangedM1 = isGunHavoc
                  ? !myGunSpec.isMelee
                  : myActor.fighterId === 'damen' ||
                    myActor.fighterId === 'marjohn' ||
                    (myActor.fighterId === 'jm' && myActor.isFlying);
                if (!isRangedM1) {
                  triggerM1(e.shiftKey);
                  return;
                }
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore synthetic pointer
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const maxRange = isGunHavoc
                  ? myGunSpec.range
                  : myActor.fighterId === 'jm'
                  ? 16.0
                  : myActor.fighterId === 'damen'
                  ? 10.2
                  : 8.5;
                m1SwipeRef.current = {
                  pointerId: e.pointerId,
                  cx,
                  cy,
                  downAt: performance.now(),
                  aimMode: false,
                  maxDragDist: 0,
                  cancelled: false,
                  aimX: myActor.x + Math.sin(myActor.rotY) * maxRange,
                  aimZ: myActor.z + Math.cos(myActor.rotY) * maxRange,
                  shiftHeld: e.shiftKey,
                };
              }}
              onPointerMove={(e) => {
                const g = m1SwipeRef.current;
                if (!g || g.pointerId !== e.pointerId) return;
                const dx = e.clientX - g.cx;
                const dy = e.clientY - g.cy;
                const dist = Math.hypot(dx, dy);
                const elapsed = performance.now() - g.downAt;
                g.maxDragDist = Math.max(g.maxDragDist, dist);
                const maxR = 48;
                if (!g.aimMode && shouldEnterDragAim(dist, elapsed)) {
                  g.aimMode = true;
                  setAimOverlay({
                    slot: 0,
                    label: m1ActiveName,
                    cancelled: false,
                    cx: g.cx,
                    cy: g.cy,
                  });
                }
                if (!g.aimMode) return;
                const clamped = Math.min(dist, maxR);
                const kx = dist > 0.1 ? (dx / dist) * clamped : 0;
                const ky = dist > 0.1 ? (dy / dist) * clamped : 0;
                if (aimKnobRef.current) {
                  aimKnobRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
                }
                const nowCancelled = g.maxDragDist >= 28 && dist < 10;
                if (nowCancelled !== g.cancelled) {
                  g.cancelled = nowCancelled;
                  setAimOverlay((prev) => (prev ? { ...prev, cancelled: nowCancelled } : prev));
                }
                const maxRange = isGunHavoc
                  ? myGunSpec.range
                  : myActor.fighterId === 'jm'
                  ? 16.0
                  : myActor.fighterId === 'damen'
                  ? 10.2
                  : 8.5;
                const aimPt = computeSwipeAimPoint(myActor.x, myActor.z, dx / maxR, dy / maxR, maxRange);
                g.aimX = aimPt.x;
                g.aimZ = aimPt.z;
                if (aimPreviewRef) {
                  aimPreviewRef.current = {
                    active: true,
                    cancelled: g.cancelled,
                    aimKind: 'line',
                    originX: myActor.x,
                    originY: myActor.y,
                    originZ: myActor.z,
                    aimX: g.aimX,
                    aimZ: g.aimZ,
                    radius: 1.2,
                    range: maxRange,
                    colorHex: isGunHavoc
                      ? myGunSpec.colorHex
                      : resolveSkinVfxPalette(myActor.fighterId, myActor.skinId).additiveHex,
                  };
                }
              }}
              onPointerUp={(e) => {
                attackPointerId.current = null;
                const g = m1SwipeRef.current;
                if (!g || g.pointerId !== e.pointerId) return;
                m1SwipeRef.current = null;
                setAimOverlay(null);
                if (aimPreviewRef) aimPreviewRef.current.active = false;
                if (!g.cancelled) {
                  if (g.aimMode) {
                    onCastAbility(0, g.shiftHeld, { aimX: g.aimX, aimZ: g.aimZ });
                  } else {
                    triggerM1(g.shiftHeld);
                  }
                }
              }}
              onPointerCancel={(e) => {
                attackPointerId.current = null;
                if (m1SwipeRef.current?.pointerId === e.pointerId) {
                  m1SwipeRef.current = null;
                  setAimOverlay(null);
                  if (aimPreviewRef) aimPreviewRef.current.active = false;
                }
              }}
              onContextMenu={(e) => e.preventDefault()}
              className={`ui-interactive touch-none-select absolute right-0 bottom-0 rounded-full border-2 border-slate-900 flex flex-col items-center justify-center shadow-md cursor-pointer ${
                isNarrowPortrait ? 'w-[64px] h-[64px]' : isCompactScreen ? 'w-[80px] h-[80px]' : 'w-[92px] h-[92px]'
              }`}
              style={{
                backgroundColor: isGunHavoc ? myGunSpec.color : mySpec.color,
                color: '#090d16',
                ...(getCustomStyle('m1', 28) ?? {}),
              }}
            >
              <span
                data-testid="keybind-M1"
                className="hidden lg:inline-block absolute -top-1 left-0 px-1.5 py-0.2 rounded-md bg-slate-900 text-white border border-white font-mono-num text-[9px] font-bold leading-tight shadow-xs"
              >
                M1
              </span>
              {isGunHavoc && !myGunSpec.isMelee ? (
                <Crosshair className={isNarrowPortrait ? 'w-5 h-5' : isCompactScreen ? 'w-6 h-6' : 'w-7 h-7'} />
              ) : (
                <Swords className={isNarrowPortrait ? 'w-5 h-5' : isCompactScreen ? 'w-6 h-6' : 'w-7 h-7'} />
              )}
              <span className="font-display font-bold text-[10px] sm:text-[11px] uppercase mt-0.5 leading-none max-w-[60px] sm:max-w-none truncate">
                {m1ActiveName}
              </span>
              {(isGunHavoc && !myGunSpec.isMelee) || (!isNarrowPortrait && !isCompactScreen) ? (
                <span className="font-mono-num text-[8px] font-bold mt-0.5 opacity-90 max-w-[78px] truncate">
                  {m1SubLabel}
                </span>
              ) : null}
              {myActor.cooldowns[0] > 0.05 && (
                <span className="absolute inset-0 rounded-full bg-white/80 flex items-center justify-center font-mono-num text-xs sm:text-sm font-bold text-slate-950">
                  {myActor.cooldowns[0].toFixed(1)}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Radial Quick Emote Wheel (Key T Hold / Mobile Tap) */}
      <EmoteWheelOverlay
        open={Boolean(room.phase === 'combat' && myActor && !myActor.isKO && emoteWheelOpen)}
        equippedEmotes={normalizedEquippedEmotes}
        hoveredSlice={hoveredEmoteSlice}
        onHoverSlice={(idx) => {
          hoveredEmoteSliceRef.current = idx;
          setHoveredEmoteSlice(idx);
        }}
        onSelectSlice={(idx) => {
          const chosen = normalizedEquippedEmotes[idx];
          emoteWheelOpenRef.current = false;
          setEmoteWheelOpen(false);
          setHoveredEmoteSlice(null);
          if (chosen) {
            soundEngine.unlock();
            onEmote?.(chosen);
          }
        }}
        onCancel={() => {
          emoteWheelOpenRef.current = false;
          setEmoteWheelOpen(false);
          setHoveredEmoteSlice(null);
        }}
      />
    </div>
  );
});
