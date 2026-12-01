import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Crosshair,
  HelpCircle,
  Lock,
  LogOut,
  MessageCircle,
  Move,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Smile,
  Swords,
  Unlock,
  Users,
  Wind,
  Zap,
} from 'lucide-react';
import {
  AbilitySlot,
  ArenaActorState,
  ArenaSnapshot,
  FIGHTER_BY_ID,
  FIGHTERS,
  FighterId,
  RoomChatMessage,
  RoomState,
  TsbDummyMode,
  TsbFrontDashStyle,
} from '../shared/gameData.ts';
import {
  TSB_CHARACTER_KITS,
  TSB_DASH_CONFIG,
  TSB_RESPAWN_DELAY_SEC,
  TSB_WALL_COMBO,
  nextDummyMode,
  resolveTsbDashDirectionFromCameraIntent,
} from '../game/tsbLogic.ts';
import {
  TSB_HUD_CONTROL_IDS,
  TSB_HUD_CONTROL_SPECS,
  TsbHudControlId,
  TsbHudLayout,
  applyTsbHudPreset,
  clampTsbHudValue,
  createDefaultTsbHudLayout,
  loadSavedTsbHudLayout,
  resolveTsbHudControl,
  saveTsbHudLayout,
} from '../shared/tsbHudLayout.ts';
import { DEFAULT_EQUIPPED_EMOTES, EmoteId, MAX_EQUIPPED_EMOTES } from '../shared/emotes.ts';
import { soundEngine } from '../game/soundEngine.ts';
import { EmoteWheelOverlay, resolveEmoteWheelSlice } from './EmoteWheelOverlay.tsx';
import { FullscreenControls } from './FullscreenControls.tsx';
import { MusicToggleButton } from './MusicToggleButton.tsx';
import { RoomChatBox } from './RoomChatBox.tsx';
import type { DamagePopup, HitFlashInfo } from './ArenaViewport.tsx';

export type TsbDashDirection = 'front' | 'back' | 'left' | 'right' | 'evasive';

interface TsbCombatHUDProps {
  room: RoomState;
  playerId: string;
  snapshot: ArenaSnapshot | null;
  coins: number;
  onlineCount: number;
  shiftLockEnabled: boolean;
  frontDashStyle?: TsbFrontDashStyle;
  showHitboxes: boolean;
  cameraYawRef: React.MutableRefObject<number>;
  tsbOrbitRef?: React.MutableRefObject<{ deltaYaw: number; deltaPitch: number }>;
  damagePopups: DamagePopup[];
  hitFlash: HitFlashInfo | null;
  chatMessages: RoomChatMessage[];
  unreadChatCount: number;
  chatOpen: boolean;
  equippedEmotes?: EmoteId[];
  onToggleChat: () => void;
  onSendChat: (text: string) => void;
  onToggleShiftLock: () => void;
  onChangeFrontDashStyle?: (style: TsbFrontDashStyle) => void;
  onToggleShowHitboxes: () => void;
  onMoveInput: (moveX: number, moveZ: number) => void;
  onJump: () => void;
  onJumpHeldChange: (held: boolean) => void;
  onBlockHoldChange: (held: boolean) => void;
  onTsbM1: (jumpHeld: boolean) => void;
  onTsbDash: (dir: TsbDashDirection) => void;
  onCastAbility: (slot: AbilitySlot) => void;
  onThrowDebris: () => void;
  onSwitchCharacter: (fighterId: FighterId) => void;
  onSetDummyMode: (mode: TsbDummyMode) => void;
  onSetAiCount: (count: number) => void;
  onEmote?: (emoteId: EmoteId | null) => void;
  onLeave: () => void;
}

const TSB_SKILL_SLOTS: ReadonlyArray<AbilitySlot> = [2, 3, 4, 7];

const DUMMY_MODE_LABEL: Record<TsbDummyMode, string> = {
  idle: 'Idle',
  auto_block: 'Auto-Block',
  auto_evasive: 'Auto-Evasive',
};

const FIGHTER_ACCENT_HEX: Record<FighterId, string> = {
  prime: '#f43f5e',
  jm: '#f59e0b',
  khen: '#a855f7',
  marjohn: '#0ea5e9',
  damen: '#eab308',
};

export const TsbCombatHUD: React.FC<TsbCombatHUDProps> = React.memo(({
  room,
  playerId,
  snapshot,
  coins,
  onlineCount,
  shiftLockEnabled,
  showHitboxes,
  cameraYawRef,
  tsbOrbitRef,
  damagePopups,
  hitFlash,
  chatMessages,
  unreadChatCount,
  chatOpen,
  equippedEmotes = DEFAULT_EQUIPPED_EMOTES,
  onToggleChat,
  onSendChat,
  onToggleShiftLock,
  onToggleShowHitboxes,
  onMoveInput,
  onJump,
  onJumpHeldChange,
  onBlockHoldChange,
  onTsbM1,
  onTsbDash,
  onCastAbility,
  onThrowDebris,
  onSwitchCharacter,
  onSetDummyMode,
  onSetAiCount,
  onEmote,
  onLeave,
}) => {
  const [rosterOpen, setRosterOpen] = useState(false);
  const [charPickerOpen, setCharPickerOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [setupMenuOpen, setSetupMenuOpen] = useState(false);
  const [hudEditMode, setHudEditMode] = useState(false);
  const [selectedHudId, setSelectedHudId] = useState<TsbHudControlId>('joystick');
  const [hudLayout, setHudLayout] = useState<TsbHudLayout>(() => loadSavedTsbHudLayout());
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [hoveredEmoteSlice, setHoveredEmoteSlice] = useState<number | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 720 }
  );
  const [isTouchLayout, setIsTouchLayout] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth <= 960 ||
        navigator.maxTouchPoints > 0 ||
        (window.matchMedia?.('(pointer: coarse)').matches ?? false)
      : false
  );
  const isCompactHud = isTouchLayout || viewport.h <= 540 || viewport.w < 960;
  const isNarrowPortrait = viewport.w < 600;

  const keysPressedRef = useRef<Set<string>>(new Set());
  const jumpHeldRef = useRef<boolean>(false);
  const lastMoveIntentRef = useRef<{ fwd: number; right: number }>({ fwd: 0, right: 0 });
  const joyPointerIdRef = useRef<number | null>(null);
  const joyCenterRef = useRef<{ x: number; y: number; radius: number; scale: number }>({
    x: 0,
    y: 0,
    radius: 38,
    scale: 1,
  });
  const orbitPointerRef = useRef<{ id: number; lastX: number; lastY: number } | null>(null);
  const hudDragRef = useRef<{
    id: TsbHudControlId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const emoteWheelOpenRef = useRef(false);
  const hoveredEmoteSliceRef = useRef<number | null>(null);
  const onMoveInputRef = useRef(onMoveInput);
  onMoveInputRef.current = onMoveInput;

  const actors = snapshot?.actors ?? [];
  const myActor: ArenaActorState | undefined = actors.find((a) => a.playerId === playerId);
  const myActorRef = useRef<ArenaActorState | undefined>(myActor);
  myActorRef.current = myActor;

  const roster = snapshot?.tsbRoster ?? [];
  const liveOnlineCount = Math.max(
    onlineCount,
    snapshot?.tsbOnlineCount ?? 0,
    roster.filter((r) => !r.isBot).length,
    1
  );
  const dummyMode: TsbDummyMode = snapshot?.tsbDummyMode ?? 'idle';
  const aiCount = snapshot?.tsbAiCount ?? 0;

  const equippedFighterId: FighterId = myActor?.fighterId ?? 'jm';
  const fighterSpec = FIGHTER_BY_ID[equippedFighterId];
  const skills = TSB_CHARACTER_KITS[equippedFighterId];

  const isInCombatLock = Boolean(
    myActor &&
      (myActor.isKO ||
        (myActor.tsbHitstunTimer ?? 0) > 0.02 ||
        (myActor.tsbRagdollTimer ?? 0) > 0.02 ||
        (myActor.tsbRollTimer ?? 0) > 0.02 ||
        myActor.actionState === 'attack' ||
        myActor.actionState === 'skill' ||
        myActor.actionState === 'dash' ||
        myActor.actionState === 'wall_slam')
  );

  useEffect(() => {
    const updateLayout = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      setViewport({ w: vw, h: vh });
      setIsTouchLayout(
        vw <= 960 ||
          navigator.maxTouchPoints > 0 ||
          (window.matchMedia?.('(pointer: coarse)').matches ?? false)
      );
    };
    updateLayout();
    window.addEventListener('resize', updateLayout);
    window.addEventListener('orientationchange', updateLayout);
    window.visualViewport?.addEventListener('resize', updateLayout);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('orientationchange', updateLayout);
      window.visualViewport?.removeEventListener('resize', updateLayout);
    };
  }, []);

  const persistHudLayout = (next: TsbHudLayout) => {
    setHudLayout(next);
    saveTsbHudLayout(next);
  };

  const updateHudControl = (
    id: TsbHudControlId,
    patch: Partial<{ xPct: number; yPct: number; scale: number; opacity: number }>
  ) => {
    setHudLayout((prev) => {
      const cur = resolveTsbHudControl(prev, id, viewport.w, viewport.h, isTouchLayout);
      const next: TsbHudLayout = {
        version: 1,
        customized: true,
        controls: {
          ...prev.controls,
          [id]: {
            xPct: Math.round(clampTsbHudValue(patch.xPct ?? cur.xPct, 6, 94) * 10) / 10,
            yPct: Math.round(clampTsbHudValue(patch.yPct ?? cur.yPct, 12, 93) * 10) / 10,
            scale: Math.round(clampTsbHudValue(patch.scale ?? cur.scale, 0.65, 1.65) * 100) / 100,
            opacity: Math.round(clampTsbHudValue(patch.opacity ?? cur.opacity, 0.35, 1.0) * 100) / 100,
          },
        },
      };
      saveTsbHudLayout(next);
      return next;
    });
  };

  const computeAndSendMove = () => {
    const k = keysPressedRef.current;
    let fwd = 0;
    let right = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) right += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) right -= 1;

    lastMoveIntentRef.current = { fwd, right };
    if (fwd === 0 && right === 0) {
      onMoveInput(0, 0);
      return;
    }
    const len = Math.hypot(fwd, right);
    const nf = fwd / len;
    const nr = right / len;
    const yaw = cameraYawRef.current;
    const camFwdX = Math.sin(yaw);
    const camFwdZ = Math.cos(yaw);
    const camRightX = -Math.cos(yaw);
    const camRightZ = Math.sin(yaw);
    onMoveInput(camFwdX * nf + camRightX * nr, camFwdZ * nf + camRightZ * nr);
  };

  const computeDashDirectionFromInputs = (): TsbDashDirection => {
    const me = myActorRef.current;
    if (me && (me.tsbRagdollTimer ?? 0) > 0.02 && (me.tsbRollTimer ?? 0) <= 0.02) {
      return 'evasive';
    }
    const { fwd, right } = lastMoveIntentRef.current;
    return resolveTsbDashDirectionFromCameraIntent(fwd, right);
  };

  const closeEmoteWheel = () => {
    if (!emoteWheelOpenRef.current) return;
    emoteWheelOpenRef.current = false;
    setEmoteWheelOpen(false);
    hoveredEmoteSliceRef.current = null;
    setHoveredEmoteSlice(null);
  };

  // Keyboard bindings tailored specifically for TSB Battlegrounds controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.code === 'ShiftLeft' && !e.repeat) {
        e.preventDefault();
        soundEngine.unlock();
        soundEngine.play('uiSelect');
        onToggleShiftLock();
        return;
      }

      if (e.code === 'KeyT' && !e.repeat) {
        soundEngine.unlock();
        soundEngine.play('uiClick');
        emoteWheelOpenRef.current = true;
        setEmoteWheelOpen(true);
        hoveredEmoteSliceRef.current = null;
        setHoveredEmoteSlice(null);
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
        const chosen = equippedEmotes[idx];
        closeEmoteWheel();
        if (chosen) {
          onEmote?.(chosen);
        }
        return;
      }

      if (!e.repeat) {
        keysPressedRef.current.add(e.code);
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
        computeAndSendMove();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          closeEmoteWheel();
          jumpHeldRef.current = true;
          onJumpHeldChange(true);
          onJump();
        }
        return;
      }

      if (e.code === 'Escape') {
        closeEmoteWheel();
        setRosterOpen(false);
        setCharPickerOpen(false);
        setControlsOpen(false);
        setSetupMenuOpen(false);
        setHudEditMode(false);
        return;
      }

      if (e.repeat) return;

      if (e.code === 'KeyJ') {
        closeEmoteWheel();
        onTsbM1(jumpHeldRef.current);
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        closeEmoteWheel();
        onTsbDash(computeDashDirectionFromInputs());
      } else if (e.code === 'KeyF') {
        closeEmoteWheel();
        onBlockHoldChange(true);
        onCastAbility(1);
      } else if (e.code === 'KeyE') {
        closeEmoteWheel();
        onThrowDebris();
      } else if (e.code === 'Digit1') {
        onCastAbility(TSB_SKILL_SLOTS[0]);
      } else if (e.code === 'Digit2') {
        onCastAbility(TSB_SKILL_SLOTS[1]);
      } else if (e.code === 'Digit3') {
        onCastAbility(TSB_SKILL_SLOTS[2]);
      } else if (e.code === 'Digit4') {
        onCastAbility(TSB_SKILL_SLOTS[3]);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
      if (e.code === 'KeyT') {
        if (emoteWheelOpenRef.current) {
          const slice = hoveredEmoteSliceRef.current;
          closeEmoteWheel();
          if (slice !== null && equippedEmotes[slice]) {
            onEmote?.(equippedEmotes[slice]);
          }
        }
        return;
      }
      if (e.code === 'Space') {
        jumpHeldRef.current = false;
        onJumpHeldChange(false);
      } else if (e.code === 'KeyF') {
        onBlockHoldChange(false);
      } else if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        computeAndSendMove();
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

    const onWindowBlur = () => {
      keysPressedRef.current.clear();
      jumpHeldRef.current = false;
      onJumpHeldChange(false);
      onBlockHoldChange(false);
      onMoveInput(0, 0);
      closeEmoteWheel();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onPointerMoveWheel, { passive: true });
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMoveWheel);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    equippedEmotes,
    onBlockHoldChange,
    onCastAbility,
    onEmote,
    onJump,
    onJumpHeldChange,
    onMoveInput,
    onThrowDebris,
    onToggleShiftLock,
    onTsbDash,
    onTsbM1,
  ]);

  // Global window pointer tracking for BOTH Virtual Joystick (360° smooth pull!) & HUD Customizer Drag
  const applyJoyDelta = (clientX: number, clientY: number) => {
    const { x: cx, y: cy, radius, scale } = joyCenterRef.current;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, radius);
    const nx = dist > 3 ? dx / dist : 0;
    const ny = dist > 3 ? dy / dist : 0;
    const invScale = scale > 0.1 ? 1 / scale : 1;
    setJoyKnob({ x: nx * clamped * invScale, y: ny * clamped * invScale, active: true });

    if (dist <= 5) {
      lastMoveIntentRef.current = { fwd: 0, right: 0 };
      onMoveInputRef.current(0, 0);
      return;
    }
    const mag = Math.min(1, dist / Math.max(12, radius));
    const right = nx * mag;
    const fwd = -ny * mag;
    lastMoveIntentRef.current = { fwd, right };
    const yaw = cameraYawRef.current;
    const camFwdX = Math.sin(yaw);
    const camFwdZ = Math.cos(yaw);
    const camRightX = -Math.cos(yaw);
    const camRightZ = Math.sin(yaw);
    onMoveInputRef.current(camFwdX * fwd + camRightX * right, camFwdZ * fwd + camRightZ * right);
  };

  useEffect(() => {
    const onGlobalPointerMove = (e: PointerEvent) => {
      if (hudDragRef.current && hudDragRef.current.pointerId === e.pointerId) {
        const drag = hudDragRef.current;
        const vw = Math.max(1, window.visualViewport?.width ?? window.innerWidth);
        const vh = Math.max(1, window.visualViewport?.height ?? window.innerHeight);
        const nextX = ((e.clientX - drag.offsetX) / vw) * 100;
        const nextY = ((e.clientY - drag.offsetY) / vh) * 100;
        updateHudControl(drag.id, { xPct: nextX, yPct: nextY });
        return;
      }

      if (joyPointerIdRef.current !== null && joyPointerIdRef.current === e.pointerId) {
        applyJoyDelta(e.clientX, e.clientY);
      }
    };

    const onGlobalPointerUpOrCancel = (e: PointerEvent) => {
      if (hudDragRef.current && hudDragRef.current.pointerId === e.pointerId) {
        hudDragRef.current = null;
      }
      if (joyPointerIdRef.current !== null && joyPointerIdRef.current === e.pointerId) {
        joyPointerIdRef.current = null;
        setJoyKnob({ x: 0, y: 0, active: false });
        lastMoveIntentRef.current = { fwd: 0, right: 0 };
        onMoveInputRef.current(0, 0);
      }
    };

    window.addEventListener('pointermove', onGlobalPointerMove, { passive: true });
    window.addEventListener('pointerup', onGlobalPointerUpOrCancel);
    window.addEventListener('pointercancel', onGlobalPointerUpOrCancel);
    return () => {
      window.removeEventListener('pointermove', onGlobalPointerMove);
      window.removeEventListener('pointerup', onGlobalPointerUpOrCancel);
      window.removeEventListener('pointercancel', onGlobalPointerUpOrCancel);
    };
  }, [viewport.w, viewport.h, isTouchLayout]);

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hudEditMode) return;
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    const joyScale = resolveTsbHudControl(hudLayout, 'joystick', viewport.w, viewport.h, isTouchLayout).scale;
    const radius = Math.max(26, rect.width * 0.40);
    joyPointerIdRef.current = e.pointerId;
    joyCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      radius,
      scale: joyScale,
    };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Window-level listeners still track pointer smoothly even if capture fails
    }
    applyJoyDelta(e.clientX, e.clientY);
  };

  // Start dragging a HUD widget when hudEditMode is active
  const beginHudDrag = (id: TsbHudControlId, e: React.PointerEvent) => {
    if (!hudEditMode) return false;
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    setSelectedHudId(id);
    const cur = resolveTsbHudControl(hudLayout, id, viewport.w, viewport.h, isTouchLayout);
    const centerPxX = (cur.xPct / 100) * viewport.w;
    const centerPxY = (cur.yPct / 100) * viewport.h;
    hudDragRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - centerPxX,
      offsetY: e.clientY - centerPxY,
    };
    return true;
  };

  // Mobile Right-Side 360° Free Orbit Touch Drag Pad
  const handleOrbitTouchDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hudEditMode) return;
    if (e.pointerType !== 'touch' && !isTouchLayout) return;
    orbitPointerRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic / already-released touch pointer capture errors
    }
  };

  const handleOrbitTouchMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = orbitPointerRef.current;
    if (!p || p.id !== e.pointerId || !tsbOrbitRef) return;
    const dx = e.clientX - p.lastX;
    const dy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    tsbOrbitRef.current.deltaYaw -= dx * 0.007;
    tsbOrbitRef.current.deltaPitch += dy * 0.006;
  };

  const handleOrbitTouchUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (orbitPointerRef.current?.id === e.pointerId) {
      orbitPointerRef.current = null;
    }
  };

  const hpPct = myActor ? Math.max(0, Math.min(100, (myActor.hp / myActor.maxHp) * 100)) : 100;
  const evasiveCd = Math.max(0, myActor?.tsbEvasiveCooldown ?? 0);
  const frontBackCd = Math.max(0, myActor?.tsbFrontBackDashCooldown ?? 0);
  const sideCd = Math.max(0, myActor?.tsbSideDashCooldown ?? 0);
  const wallCd = Math.max(0, myActor?.tsbWallComboCooldown ?? 0);
  const wallWindow = Math.max(0, myActor?.tsbWallComboWindowTimer ?? 0);
  const isRagdolled = Boolean(myActor && (myActor.tsbRagdollTimer ?? 0) > 0.02 && (myActor.tsbRollTimer ?? 0) <= 0.02);
  const isRolled = Boolean(myActor && (myActor.tsbRollTimer ?? 0) > 0.02);
  const isGuardBroken = Boolean(myActor && (myActor.tsbGuardBreakTimer ?? 0) > 0.02);
  const isBlocking = Boolean(myActor?.shieldActive || myActor?.blockHeld);
  const isCountering = Boolean(myActor && (myActor.tsbCounterWindowTimer ?? 0) > 0.02);
  const carryingDebris = Boolean(myActor?.tsbCarryingDebris);
  const cooldowns = myActor?.tsbCooldowns ?? [0, 0, 0, 0];

  const statusTag = myActor?.isKO
    ? 'KNOCKED OUT'
    : isGuardBroken
    ? 'GUARD BROKEN'
    : isRolled
    ? 'DOWN SLAMMED · NO EVASIVE'
    : isRagdolled
    ? 'RAGDOLLED · PRESS [Q] EVASIVE'
    : isCountering
    ? 'COUNTER STANCE ACTIVE'
    : isBlocking
    ? 'BLOCKING (120°)'
    : myActor?.tsbBlackFlashReady
    ? 'BLACK FLASH READY (24%)'
    : myActor?.tsbCritReady
    ? 'CRIT M1 READY (10%)'
    : null;

  const joyT = resolveTsbHudControl(hudLayout, 'joystick', viewport.w, viewport.h, isTouchLayout);
  const hpSkillsT = resolveTsbHudControl(hudLayout, 'hpSkills', viewport.w, viewport.h, isTouchLayout);
  const m1T = resolveTsbHudControl(hudLayout, 'm1', viewport.w, viewport.h, isTouchLayout);
  const dashT = resolveTsbHudControl(hudLayout, 'dash', viewport.w, viewport.h, isTouchLayout);
  const blockT = resolveTsbHudControl(hudLayout, 'block', viewport.w, viewport.h, isTouchLayout);
  const jumpT = resolveTsbHudControl(hudLayout, 'jump', viewport.w, viewport.h, isTouchLayout);
  const utilityT = resolveTsbHudControl(hudLayout, 'utility', viewport.w, viewport.h, isTouchLayout);
  const selectedT = resolveTsbHudControl(hudLayout, selectedHudId, viewport.w, viewport.h, isTouchLayout);

  const showTouchControls = isTouchLayout || hudEditMode;
  const editRingClass = (id: TsbHudControlId) =>
    hudEditMode
      ? selectedHudId === id
        ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-slate-950/60 cursor-grab active:cursor-grabbing'
        : 'ring-1 ring-sky-400/70 cursor-grab'
      : '';

  return (
    <div
      data-testid="tsb-hud-root"
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 w-full h-full z-10 pointer-events-none select-none overflow-hidden safe-area-pad"
    >
      {/* Mobile Right-Side 360 Orbit Drag Layer (sits behind interactive buttons on right half) */}
      {isTouchLayout && !hudEditMode && (
        <div
          data-testid="tsb-mobile-orbit-pad"
          onPointerDown={handleOrbitTouchDown}
          onPointerMove={handleOrbitTouchMove}
          onPointerUp={handleOrbitTouchUp}
          onPointerCancel={handleOrbitTouchUp}
          className="fixed top-11 right-0 bottom-0 w-1/2 pointer-events-auto z-0 touch-none"
          aria-label="Drag to orbit camera 360 degrees"
        />
      )}

      {/* Hit Flash Vignette */}
      {hitFlash && (
        <div
          key={hitFlash.id}
          aria-hidden="true"
          className="fixed inset-0 z-20 pointer-events-none animate-hit-vignette"
          style={{
            background:
              hitFlash.direction === 'left'
                ? 'radial-gradient(circle at 0% 50%, rgba(244,63,94,0.44), transparent 56%)'
                : hitFlash.direction === 'right'
                ? 'radial-gradient(circle at 100% 50%, rgba(244,63,94,0.44), transparent 56%)'
                : hitFlash.direction === 'top'
                ? 'radial-gradient(circle at 50% 0%, rgba(244,63,94,0.44), transparent 56%)'
                : hitFlash.direction === 'bottom'
                ? 'radial-gradient(circle at 50% 100%, rgba(244,63,94,0.44), transparent 56%)'
                : 'radial-gradient(circle at 50% 50%, transparent 45%, rgba(244,63,94,0.34) 100%)',
          }}
        />
      )}

      {/* Floating Combat Damage Popups */}
      {damagePopups.map((p) => (
        <div
          key={p.id}
          className="fixed z-25 pointer-events-none animate-dmg-float flex flex-col items-center"
          style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
        >
          {p.label && (
            <span
              className="font-display font-bold text-[9px] sm:text-[10px] tracking-wider px-1.5 py-0.5 rounded bg-white/95 border border-slate-300 shadow-sm uppercase whitespace-nowrap"
              style={{ color: p.color === '#facc15' || p.color === '#38bdf8' ? '#0f172a' : p.color }}
            >
              {p.label}
            </span>
          )}
          {p.amount > 0 && (
            <span
              className={`font-display font-bold font-mono-num px-1.5 rounded-md bg-white/92 border border-slate-300 shadow-sm ${
                p.isBig ? 'text-sm sm:text-base text-rose-700' : 'text-xs sm:text-sm text-slate-950'
              }`}
            >
              -{p.amount}%
            </span>
          )}
        </div>
      ))}

      {/* Shift-Lock Center Crosshair */}
      {shiftLockEnabled && !myActor?.isKO && !hudEditMode && (
        <div
          data-testid="tsb-crosshair"
          aria-hidden="true"
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none flex items-center justify-center"
        >
          <div className="relative w-7 h-7 flex items-center justify-center">
            <span className="absolute w-5 h-[2px] bg-white/95 shadow-[0_0_4px_rgba(15,23,42,0.9)] rounded-full" />
            <span className="absolute h-5 w-[2px] bg-white/95 shadow-[0_0_4px_rgba(15,23,42,0.9)] rounded-full" />
            <span className="w-2 h-2 rounded-full border-2 border-amber-400 bg-slate-950/60" />
          </div>
        </div>
      )}

      {/* TOP BAR: Compact single-row header with HUD Adjust button */}
      <div
        className={`fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-1.5 pointer-events-none ${
          isCompactHud ? 'px-2.5 pt-1.5' : 'px-3 pt-2.5'
        }`}
      >
        {/* Top-Left Cluster */}
        <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto relative min-w-0">
          <button
            type="button"
            data-testid="tsb-online-pill"
            onClick={() => {
              soundEngine.play('uiClick');
              setRosterOpen((v) => !v);
              setCharPickerOpen(false);
              setControlsOpen(false);
              setSetupMenuOpen(false);
            }}
            className={`${
              isCompactHud ? 'h-7 px-2 rounded-lg text-[10px] gap-1' : 'h-9 px-3 rounded-xl text-xs gap-1.5'
            } bg-slate-950/92 hover:bg-slate-900 border border-emerald-400/75 text-white font-display font-bold flex items-center shadow-md cursor-pointer shrink-0`}
          >
            <Users className={`${isCompactHud ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-emerald-400 shrink-0`} />
            <span className="tracking-wide whitespace-nowrap">
              {isCompactHud ? `TSB: ${liveOnlineCount}` : `ONLINE IN TSB: ${liveOnlineCount}`}
            </span>
            {rosterOpen ? (
              <ChevronUp className="w-3 h-3 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
            )}
          </button>

          <button
            type="button"
            data-testid="tsb-characters-btn"
            onClick={() => {
              soundEngine.play('uiClick');
              setCharPickerOpen((v) => !v);
              setRosterOpen(false);
              setControlsOpen(false);
              setSetupMenuOpen(false);
            }}
            className={`${
              isCompactHud
                ? 'h-7 px-2 rounded-lg text-[10px] gap-1 max-w-[96px]'
                : 'h-9 px-3 rounded-xl text-xs gap-1.5'
            } bg-white/95 hover:bg-white border border-slate-300 text-slate-900 font-display font-bold flex items-center shadow-sm cursor-pointer shrink-0`}
            title="Switch Character Anytime Out of Combat"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: FIGHTER_ACCENT_HEX[equippedFighterId] }}
            />
            <span className="truncate whitespace-nowrap">
              {isCompactHud ? fighterSpec.name : `Characters · ${fighterSpec.name}`}
            </span>
          </button>

          {isCompactHud ? (
            <button
              type="button"
              data-testid="tsb-setup-btn"
              onClick={() => {
                soundEngine.play('uiClick');
                setSetupMenuOpen((v) => !v);
                setRosterOpen(false);
                setCharPickerOpen(false);
                setControlsOpen(false);
              }}
              className={`h-7 px-2 rounded-lg border font-display font-bold text-[10px] flex items-center gap-1 shadow-sm cursor-pointer shrink-0 whitespace-nowrap ${
                setupMenuOpen || showHitboxes || aiCount > 0
                  ? 'bg-amber-400 border-amber-500 text-slate-950'
                  : 'bg-white/95 hover:bg-white border-slate-300 text-slate-800'
              }`}
              title="Arena Setup (Dummy, AI, Hitboxes, HUD)"
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              <span>Setup</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                data-testid="tsb-dummy-mode-btn"
                onClick={() => {
                  soundEngine.play('uiSelect');
                  onSetDummyMode(nextDummyMode(dummyMode));
                }}
                className="h-9 px-2.5 rounded-xl bg-white/95 hover:bg-white border border-slate-300 text-slate-800 font-display font-bold text-[11px] flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
                title="Cycle Practice Dummy AI (Idle / Auto-Block / Auto-Evasive)"
              >
                <Shield className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>Dummy: {DUMMY_MODE_LABEL[dummyMode]}</span>
              </button>

              <button
                type="button"
                data-testid="tsb-ai-count-btn"
                onClick={() => {
                  soundEngine.play('uiSelect');
                  onSetAiCount((aiCount + 1) % 5);
                }}
                className={`h-9 px-2.5 rounded-xl border font-display font-bold text-[11px] flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap ${
                  aiCount > 0
                    ? 'bg-amber-400 border-amber-500 text-slate-950'
                    : 'bg-white/95 hover:bg-white border-slate-300 text-slate-800'
                }`}
                title="Spawn 0-4 roaming TSB AI Fighters"
              >
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span>AI Fighters: {aiCount}</span>
              </button>
            </>
          )}

          {/* Direct HUD Adjust / Resize Button */}
          <button
            type="button"
            data-testid="tsb-hud-edit-btn"
            onClick={() => {
              soundEngine.play('uiClick');
              setHudEditMode((v) => !v);
              setSetupMenuOpen(false);
              setRosterOpen(false);
              setCharPickerOpen(false);
              setControlsOpen(false);
            }}
            className={`${
              isCompactHud ? 'h-7 px-2 rounded-lg text-[10px] gap-1' : 'h-9 px-2.5 rounded-xl text-[11px] gap-1'
            } border font-display font-bold flex items-center shadow-sm cursor-pointer shrink-0 whitespace-nowrap ${
              hudEditMode
                ? 'bg-amber-400 border-amber-500 text-slate-950'
                : 'bg-white/95 hover:bg-white border-slate-300 text-slate-800'
            }`}
            title="Move & Resize HUD Buttons"
          >
            <Move className="w-3 h-3 shrink-0" />
            <span>HUD</span>
          </button>

          {/* Compact Phone Setup Popover */}
          {isCompactHud && setupMenuOpen && (
            <div
              data-testid="tsb-setup-popover"
              className="absolute top-8 left-0 w-64 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-xl bg-slate-950/96 border border-slate-700 text-white p-2.5 shadow-xl z-40 space-y-1.5"
            >
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <span className="font-display font-bold text-[11px] uppercase tracking-wider text-amber-400">
                  TSB Match Setup
                </span>
                <button
                  type="button"
                  onClick={() => setSetupMenuOpen(false)}
                  className="text-[11px] text-slate-400 hover:text-white px-1 cursor-pointer"
                >
                  Close
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.play('uiClick');
                  setSetupMenuOpen(false);
                  setHudEditMode(true);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-amber-400 border border-amber-500 text-slate-950 font-display font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
              >
                <Move className="w-3.5 h-3.5 shrink-0" />
                <span>Adjust / Resize HUD Buttons</span>
              </button>

              <button
                type="button"
                data-testid="tsb-hitboxes-toggle"
                onClick={() => {
                  soundEngine.play('uiClick');
                  onToggleShowHitboxes();
                }}
                className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-display font-bold text-left cursor-pointer ${
                  showHitboxes
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'bg-slate-900 border-slate-700 text-slate-200'
                }`}
              >
                Show Hitboxes: {showHitboxes ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                data-testid="tsb-dummy-mode-btn"
                onClick={() => {
                  soundEngine.play('uiSelect');
                  onSetDummyMode(nextDummyMode(dummyMode));
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-display font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Dummy: {DUMMY_MODE_LABEL[dummyMode]}</span>
              </button>

              <button
                type="button"
                data-testid="tsb-ai-count-btn"
                onClick={() => {
                  soundEngine.play('uiSelect');
                  onSetAiCount((aiCount + 1) % 5);
                }}
                className={`w-full px-2.5 py-1.5 rounded-lg border font-display font-bold text-[11px] flex items-center gap-1.5 cursor-pointer ${
                  aiCount > 0
                    ? 'bg-amber-400 border-amber-500 text-slate-950'
                    : 'bg-slate-900 border-slate-700 text-slate-100'
                }`}
              >
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span>AI Fighters: {aiCount}</span>
              </button>
            </div>
          )}

          {/* Server Roster Dropdown */}
          {rosterOpen && (
            <div
              data-testid="tsb-server-roster"
              className="absolute top-9 sm:top-11 left-0 w-72 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl bg-slate-950/95 border border-slate-700 text-white p-3 shadow-xl z-40"
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                <span className="font-display font-bold text-xs tracking-wider text-emerald-400 uppercase">
                  TSB Public Server ({room.roomCode})
                </span>
                <span className="text-[11px] font-mono-num text-slate-300">
                  {liveOnlineCount} Online
                </span>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1">
                {roster.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2 text-center">No players synced yet.</p>
                ) : (
                  roster.map((entry) => {
                    const f = FIGHTER_BY_ID[entry.fighterId];
                    const isMe = entry.playerId === playerId;
                    return (
                      <div
                        key={entry.playerId}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs ${
                          isMe ? 'bg-slate-800 border border-amber-400/50' : 'bg-slate-900/90'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: FIGHTER_ACCENT_HEX[entry.fighterId] }}
                          />
                          <span className="font-semibold truncate">
                            {entry.name}
                            {isMe ? ' (You)' : ''}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-display uppercase shrink-0">
                            {f?.name ?? entry.fighterId}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono-num shrink-0">
                          <span className="text-amber-400 font-bold inline-flex items-center gap-0.5" title="Kill Streak">
                            {entry.killStreak}
                            <Zap className="w-3 h-3" />
                          </span>
                          <span className="text-slate-300 text-[11px]">{entry.kills}K</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* On-the-Fly Character Switcher Popover */}
          {charPickerOpen && (
            <div
              data-testid="tsb-character-picker"
              className="absolute top-9 sm:top-11 left-0 w-72 sm:w-96 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl bg-white border border-slate-300 text-slate-900 p-2.5 sm:p-3 shadow-xl z-40"
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200">
                <div>
                  <h3 className="font-display font-bold text-xs uppercase tracking-wider text-slate-900">
                    Switch TSB Character
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    {isInCombatLock
                      ? 'Wait until out of combat / respawned to swap.'
                      : 'Switches cleanly & resets cooldowns at safe spawn.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCharPickerOpen(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {FIGHTERS.map((f) => {
                  const active = f.id === equippedFighterId;
                  const kit = TSB_CHARACTER_KITS[f.id];
                  return (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={`tsb-pick-${f.id}`}
                      disabled={isInCombatLock && !active}
                      onClick={() => {
                        soundEngine.play('uiSelect');
                        onSwitchCharacter(f.id);
                        setCharPickerOpen(false);
                      }}
                      className={`w-full text-left p-2 rounded-xl border transition cursor-pointer disabled:opacity-45 ${
                        active
                          ? 'bg-slate-900 text-white border-amber-400'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: FIGHTER_ACCENT_HEX[f.id] }}
                          />
                          <span className="font-display font-bold text-xs">{f.name}</span>
                        </div>
                        <span
                          className={`text-[10px] font-display font-bold uppercase px-1.5 py-0.5 rounded ${
                            kit[3].isCounter
                              ? active
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-amber-100 text-amber-900'
                              : active
                              ? 'bg-slate-700 text-slate-200'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {kit[3].isCounter ? 'Has Counter (4)' : 'No Counter'}
                        </span>
                      </div>
                      <p className={`text-[10px] mt-1 truncate ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        {kit.map((s) => `${s.slot}:${s.name}`).join(' · ')}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right Cluster: Kills/Streak/Coins + Shift-Lock + Help + Chat + Music + FS + Leave */}
        <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto relative shrink-0">
          <div
            className={`${
              isCompactHud ? 'h-7 px-1.5 rounded-lg text-[10px] gap-1' : 'h-9 px-2.5 rounded-xl text-xs gap-2'
            } bg-white/95 border border-slate-300 shadow-sm flex items-center font-mono-num text-slate-900`}
          >
            <span className="font-bold">{myActor?.kills ?? 0}{isCompactHud ? 'K' : ' KOs'}</span>
            {!isCompactHud && (
              <>
                <span className="text-amber-600 font-bold inline-flex items-center gap-0.5">
                  {myActor?.tsbKillStreak ?? 0}
                  <Zap className="w-3 h-3" />
                </span>
                <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                  <Coins className="w-3.5 h-3.5" />
                  {coins.toLocaleString()}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            data-testid="tsb-shift-lock-btn"
            onClick={() => {
              soundEngine.play('uiSelect');
              onToggleShiftLock();
            }}
            className={`${
              isCompactHud ? 'h-7 px-2 rounded-lg text-[10px] gap-1' : 'h-9 px-3 rounded-xl text-xs gap-1.5'
            } border font-display font-bold flex items-center shadow-sm cursor-pointer whitespace-nowrap ${
              shiftLockEnabled
                ? 'bg-amber-400 border-amber-500 text-slate-950'
                : 'bg-white/95 hover:bg-white border-slate-300 text-slate-800'
            }`}
            title="Toggle Shift-Lock [Left Shift]"
          >
            {shiftLockEnabled ? (
              <Lock className={`${isCompactHud ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`} />
            ) : (
              <Unlock className={`${isCompactHud ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`} />
            )}
            <span>{isCompactHud ? `Lock ${shiftLockEnabled ? 'ON' : 'OFF'}` : `Shift-Lock ${shiftLockEnabled ? 'ON' : 'OFF'}`}</span>
          </button>

          <button
            type="button"
            data-testid="tsb-controls-btn"
            onClick={() => {
              soundEngine.play('uiClick');
              setControlsOpen((v) => !v);
              setRosterOpen(false);
              setCharPickerOpen(false);
              setSetupMenuOpen(false);
            }}
            className={`${
              isCompactHud ? 'h-7 w-7 rounded-lg' : 'h-9 w-9 rounded-xl'
            } bg-white/95 hover:bg-white border border-slate-300 text-slate-800 flex items-center justify-center shadow-sm cursor-pointer`}
            title="TSB Controls & Tech Guide"
          >
            <HelpCircle className={isCompactHud ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          </button>

          <button
            type="button"
            onClick={onToggleChat}
            className={`relative ${
              isCompactHud ? 'h-7 w-7 rounded-lg' : 'h-9 w-9 rounded-xl'
            } bg-white/95 hover:bg-white border border-slate-300 text-slate-800 flex items-center justify-center shadow-sm cursor-pointer`}
            title="Server Chat"
          >
            <MessageCircle className={isCompactHud ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadChatCount}
              </span>
            )}
          </button>

          <MusicToggleButton compact />
          <FullscreenControls compact />

          <button
            type="button"
            data-testid="tsb-leave-btn"
            onClick={() => {
              soundEngine.play('uiClick');
              onLeave();
            }}
            className={`${
              isCompactHud ? 'h-7 px-2 rounded-lg text-[10px]' : 'h-9 px-3 rounded-xl text-xs'
            } bg-rose-600 hover:bg-rose-500 text-white font-display font-bold flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap`}
          >
            <LogOut className={`${isCompactHud ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`} />
            {!isNarrowPortrait && <span>Leave</span>}
          </button>

          {controlsOpen && (
            <div
              data-testid="tsb-controls-popover"
              className="absolute top-9 sm:top-11 right-0 w-72 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-2xl bg-slate-950/95 border border-slate-700 text-white p-3 shadow-xl z-40 text-[11px] space-y-1.5"
            >
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                <span className="font-display font-bold text-amber-400 uppercase tracking-wider">
                  TSB Combat Controls
                </span>
                <button
                  type="button"
                  onClick={() => setControlsOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p><strong className="text-amber-300">RMB Drag / Touch Drag:</strong> Free 360° Camera Orbit</p>
              <p><strong className="text-amber-300">Scroll Wheel:</strong> Camera Zoom</p>
              <p><strong className="text-amber-300">Left Shift:</strong> Toggle Shift-Lock Crosshair</p>
              <p><strong className="text-amber-300">LMB / J:</strong> 4-Hit M1 Chain (4th hits ragdoll)</p>
              <p><strong className="text-amber-300">3x M1 + Hold Space + M1:</strong> Mini-Uppercut</p>
              <p><strong className="text-amber-300">3x M1 + Jump → Air M1:</strong> Downslam (Locks Evasive)</p>
              <p><strong className="text-amber-300">Q / W+Q (Front):</strong> 0.50s Superman Dash (hits enemy at end)</p>
              <p><strong className="text-amber-300">Q + S (Back):</strong> Backward Cartwheel Dash (5s)</p>
              <p><strong className="text-amber-300">Q + A/D (Side):</strong> Smooth Side Dash (2s, skill-cancelable)</p>
              <p><strong className="text-amber-300">Q while Ragdolled:</strong> Evasive Ragdoll Cancel (18s)</p>
              <p><strong className="text-amber-300">W + Q at Wall Impact:</strong> Wall Combo (+12%)</p>
              <p><strong className="text-amber-300">Hold F:</strong> Frontal Block (0.18s = Perfect Crit → Black Flash)</p>
              <p><strong className="text-amber-300">E:</strong> Pick Up / Throw Concrete Debris (7%)</p>
              <p><strong className="text-amber-300">1 – 4:</strong> 4 Base Skills · <strong className="text-amber-300">Hold T:</strong> Emotes</p>
            </div>
          )}
        </div>
      </div>

      {/* IN-GAME HUD EDITOR PANEL (Compact floating bar at top-center so user can drag & resize every control live!) */}
      {hudEditMode && (
        <div
          data-testid="tsb-hud-editor-panel"
          className="fixed top-10 sm:top-12 left-1/2 -translate-x-1/2 z-40 pointer-events-auto w-[min(94vw,430px)] rounded-2xl bg-slate-950/95 border border-amber-400/80 text-white p-2.5 shadow-2xl space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Move className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-display font-bold text-[11px] uppercase tracking-wider text-amber-300 truncate">
                Drag Buttons · Size: {TSB_HUD_CONTROL_SPECS[selectedHudId].shortLabel}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="tsb-hud-editor-reset"
                onClick={() => {
                  soundEngine.play('uiClick');
                  persistHudLayout(createDefaultTsbHudLayout());
                }}
                className="h-6 px-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-display font-bold flex items-center gap-1 cursor-pointer"
                title="Reset HUD Positions & Sizes"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                data-testid="tsb-hud-editor-done"
                onClick={() => {
                  soundEngine.play('uiSelect');
                  setHudEditMode(false);
                }}
                className="h-6 px-2.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-display font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>Done</span>
              </button>
            </div>
          </div>

          {/* Control Target Chips */}
          <div className="flex flex-wrap items-center gap-1">
            {TSB_HUD_CONTROL_IDS.map((cid) => {
              const active = cid === selectedHudId;
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => {
                    soundEngine.play('uiClick');
                    setSelectedHudId(cid);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-display font-bold border cursor-pointer ${
                    active
                      ? 'bg-amber-400 border-amber-500 text-slate-950'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {TSB_HUD_CONTROL_SPECS[cid].shortLabel}
                </button>
              );
            })}
          </div>

          {/* Size & Opacity Sliders + Quick Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
            <label className="flex items-center gap-2 text-[10px] font-mono-num">
              <span className="font-display font-bold text-slate-300 w-9 shrink-0">
                SIZE {Math.round(selectedT.scale * 100)}%
              </span>
              <input
                data-testid="tsb-hud-scale-slider"
                type="range"
                min={65}
                max={165}
                step={5}
                value={Math.round(selectedT.scale * 100)}
                onChange={(e) => updateHudControl(selectedHudId, { scale: Number(e.target.value) / 100 })}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
            </label>
            <div className="flex items-center justify-between gap-1.5">
              <label className="flex items-center gap-1.5 text-[10px] font-mono-num flex-1">
                <span className="font-display font-bold text-slate-300 shrink-0">
                  ALPHA {Math.round(selectedT.opacity * 100)}%
                </span>
                <input
                  type="range"
                  min={35}
                  max={100}
                  step={5}
                  value={Math.round(selectedT.opacity * 100)}
                  onChange={(e) => updateHudControl(selectedHudId, { opacity: Number(e.target.value) / 100 })}
                  className="w-16 accent-sky-400 cursor-pointer"
                />
              </label>
              <div className="flex items-center gap-1 shrink-0">
                {(['compact', 'standard', 'large'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      soundEngine.play('uiSelect');
                      persistHudLayout(applyTsbHudPreset(preset, viewport.w, viewport.h, isTouchLayout));
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-display font-bold uppercase cursor-pointer"
                  >
                    {preset === 'compact' ? 'Small' : preset === 'standard' ? 'Std' : 'Big'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KO RESPAWN OVERLAY & STATUS PROMPTS */}
      <div
        className={`fixed inset-x-0 z-20 flex flex-col items-center pointer-events-none gap-1 ${
          myActor?.isKO ? 'top-1/2 -translate-y-1/2' : 'bottom-[112px] sm:bottom-[136px]'
        }`}
      >
        {myActor?.isKO && (
          <div
            data-testid="tsb-respawn-overlay"
            className="rounded-2xl bg-slate-950/92 border border-rose-500/80 px-5 py-3 text-center text-white shadow-2xl max-w-xs"
          >
            <p className="font-display font-bold text-sm sm:text-base tracking-wider text-rose-400 uppercase">
              Knocked Out
            </p>
            <p className="font-mono-num text-xl sm:text-2xl font-extrabold text-white mt-1">
              Respawning in {Math.max(0.1, myActor.tsbRespawnTimer ?? TSB_RESPAWN_DELAY_SEC).toFixed(1)}s
            </p>
            <p className="text-[10px] sm:text-[11px] text-slate-300 mt-1">
              Server stays live — dropping you right back into the arena.
            </p>
          </div>
        )}

        {!myActor?.isKO && wallWindow > 0.02 && wallCd <= 0.05 && (
          <div
            data-testid="tsb-wall-combo-prompt"
            className="px-3 py-0.5 sm:px-4 sm:py-1.5 rounded-lg bg-amber-400 border border-slate-950 text-slate-950 font-display font-extrabold text-[10px] sm:text-xs tracking-wider shadow-lg uppercase"
          >
            WALL SLAM! Press [W + Q] for Wall Combo (+{TSB_WALL_COMBO.bonusDamage}%)
          </div>
        )}

        {!myActor?.isKO && statusTag && (
          <div className="px-2.5 py-0.5 rounded-md bg-slate-950/88 border border-slate-700 text-amber-300 font-display font-bold text-[9.5px] sm:text-[11px] tracking-wider uppercase shadow-md">
            {statusTag}
          </div>
        )}

        {!myActor?.isKO && carryingDebris && (
          <div className="px-2.5 py-0.5 rounded-md bg-slate-900/92 border border-amber-400 text-amber-200 font-display font-bold text-[9.5px] sm:text-[11px] tracking-wider uppercase shadow">
            Carrying Debris — Press [E] to Throw (7%)
          </div>
        )}
      </div>

      {/* Live Chat Drawer */}
      {chatOpen && (
        <div className="fixed left-2 top-10 sm:left-3 sm:top-14 z-35 pointer-events-auto">
          <RoomChatBox
            messages={chatMessages}
            playerId={playerId}
            isOpen={chatOpen}
            inMatch
            unreadCount={unreadChatCount}
            onToggleOpen={onToggleChat}
            onSendMessage={onSendChat}
          />
        </div>
      )}

      {/* Emote Wheel Overlay */}
      <EmoteWheelOverlay
        open={emoteWheelOpen}
        equippedEmotes={equippedEmotes}
        hoveredSlice={hoveredEmoteSlice}
        onHoverSlice={setHoveredEmoteSlice}
        onSelectSlice={(idx: number) => {
          closeEmoteWheel();
          const em = equippedEmotes[idx];
          if (em) onEmote?.(em);
        }}
        onCancel={closeEmoteWheel}
      />

      {/* 1. VIRTUAL JOYSTICK (Positioned comfortably inward from bottom-left bezel + full 360° window tracking) */}
      {showTouchControls && (
        <div
          className="fixed z-25 pointer-events-auto"
          style={{
            left: `${joyT.xPct}%`,
            top: `${joyT.yPct}%`,
            transform: `translate(-50%, -50%) scale(${joyT.scale})`,
            opacity: joyT.opacity,
          }}
        >
          <div
            data-testid="tsb-joystick"
            onPointerDown={(e) => {
              if (beginHudDrag('joystick', e)) return;
              handleJoyDown(e);
            }}
            className={`relative rounded-full bg-slate-950/60 border-2 border-white/45 flex items-center justify-center touch-none shadow-lg ${
              isCompactHud ? 'w-24 h-24' : 'w-28 h-28'
            } ${editRingClass('joystick')}`}
          >
            {/* Cardinal directional markers so 360° pull directions are unmistakable */}
            <span className="pointer-events-none absolute top-1.5 text-[8px] font-bold text-white/45">▲</span>
            <span className="pointer-events-none absolute bottom-1.5 text-[8px] font-bold text-white/45">▼</span>
            <span className="pointer-events-none absolute left-1.5 text-[8px] font-bold text-white/45">◀</span>
            <span className="pointer-events-none absolute right-1.5 text-[8px] font-bold text-white/45">▶</span>
            <div
              className={`pointer-events-none rounded-full bg-white/95 border-2 border-slate-900 shadow-md ${
                isCompactHud ? 'w-9 h-9' : 'w-11 h-11'
              }`}
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            />
          </div>
          {(myActor?.comboCount ?? 0) > 1 && (
            <div className="mt-1 px-2 py-0.5 rounded-lg bg-slate-950/90 border border-amber-400/70 text-white shadow-md text-center">
              <span className="font-mono-num font-extrabold text-xs sm:text-base text-amber-400">
                {myActor?.comboCount}x
              </span>{' '}
              <span className="font-display font-bold text-[9px] uppercase tracking-wider text-slate-200">
                COMBO
              </span>
            </div>
          )}
        </div>
      )}

      {/* 2. CENTER HP BAR + 4 BASE SKILLS (1, 2, 3, 4) + READINESS STRIP */}
      <div
        onPointerDown={(e) => {
          beginHudDrag('hpSkills', e);
        }}
        className={`fixed z-25 pointer-events-auto flex flex-col items-center ${
          isCompactHud ? 'gap-1' : 'gap-1.5'
        } ${hudEditMode ? `rounded-xl p-1 ${editRingClass('hpSkills')}` : ''}`}
        style={{
          left: `${hpSkillsT.xPct}%`,
          top: `${hpSkillsT.yPct}%`,
          transform: `translate(-50%, -50%) scale(${hpSkillsT.scale})`,
          opacity: hpSkillsT.opacity,
        }}
      >
        {isCompactHud ? (
          <div className="px-2 py-0.5 rounded-md bg-slate-950/88 border border-slate-700/90 text-[9px] font-mono-num text-slate-200 flex items-center gap-2 shadow-xs">
            <span
              data-testid="tsb-evasive-badge"
              className={evasiveCd > 0.05 ? 'text-slate-400' : 'text-emerald-400 font-bold'}
            >
              EVA: {evasiveCd > 0.05 ? `${evasiveCd.toFixed(1)}s` : 'RDY'}
            </span>
            <span>
              F/B:{' '}
              <strong className={frontBackCd > 0.05 ? 'text-slate-400' : 'text-sky-400'}>
                {frontBackCd > 0.05 ? `${frontBackCd.toFixed(1)}s` : 'RDY'}
              </strong>
            </span>
            <span>
              SIDE:{' '}
              <strong className={sideCd > 0.05 ? 'text-slate-400' : 'text-amber-300'}>
                {sideCd > 0.05 ? `${sideCd.toFixed(1)}s` : 'RDY'}
              </strong>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              data-testid="tsb-hitboxes-toggle"
              onClick={() => {
                if (hudEditMode) return;
                soundEngine.play('uiClick');
                onToggleShowHitboxes();
              }}
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-display font-bold tracking-wide cursor-pointer shadow-xs transition ${
                showHitboxes
                  ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                  : 'bg-slate-900/92 hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
              title="Toggle Forward OBB Hitbox Visualizer (Green = Hit, Red = Whiff)"
            >
              Show Hitboxes: {showHitboxes ? 'ON' : 'OFF'}
            </button>

            <div
              data-testid="tsb-evasive-badge"
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-display font-bold tracking-wide shadow-xs ${
                evasiveCd > 0.05
                  ? 'bg-slate-900/90 border-slate-700 text-slate-300'
                  : 'bg-emerald-500 border-emerald-600 text-slate-950'
              }`}
            >
              EVASIVE [Q]: {evasiveCd > 0.05 ? `${evasiveCd.toFixed(1)}s` : 'READY'}
            </div>

            <div className="px-2 py-0.5 rounded-lg bg-slate-900/90 border border-slate-700 text-[10px] font-mono-num text-slate-200 flex items-center gap-2 shadow-xs">
              <span>
                F/B:{' '}
                <strong className={frontBackCd > 0.05 ? 'text-slate-400' : 'text-sky-400'}>
                  {frontBackCd > 0.05 ? `${frontBackCd.toFixed(1)}s` : 'RDY'}
                </strong>
              </span>
              <span>
                SIDE:{' '}
                <strong className={sideCd > 0.05 ? 'text-slate-400' : 'text-amber-300'}>
                  {sideCd > 0.05 ? `${sideCd.toFixed(1)}s` : 'RDY'}
                </strong>
              </span>
              <span>
                WALL:{' '}
                <strong className={wallCd > 0.05 ? 'text-slate-400' : 'text-rose-400'}>
                  {wallCd > 0.05 ? `${wallCd.toFixed(1)}s` : 'RDY'}
                </strong>
              </span>
            </div>

            <button
              type="button"
              data-testid="tsb-debris-btn"
              onClick={() => {
                if (hudEditMode) return;
                soundEngine.play('uiClick');
                onThrowDebris();
              }}
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-display font-bold cursor-pointer shadow-xs ${
                carryingDebris
                  ? 'bg-amber-400 border-amber-500 text-slate-950'
                  : 'bg-white/92 hover:bg-white border-slate-300 text-slate-800'
              }`}
              title="Pick Up or Throw Concrete Debris [E]"
            >
              {carryingDebris ? '[E] THROW DEBRIS 7%' : '[E] Debris'}
            </button>

            <button
              type="button"
              onClick={() => {
                if (hudEditMode) return;
                soundEngine.play('uiClick');
                setEmoteWheelOpen((v) => !v);
                emoteWheelOpenRef.current = !emoteWheelOpenRef.current;
              }}
              className="px-2 py-0.5 rounded-lg bg-white/92 hover:bg-white border border-slate-300 text-slate-800 text-[10px] font-display font-bold flex items-center gap-1 cursor-pointer shadow-xs"
              title="Quick Emotes [Hold T]"
            >
              <Smile className="w-3 h-3" />
              <span>Emote</span>
            </button>
          </div>
        )}

        {/* Minimalist Red HP Bar */}
        <div
          data-testid="tsb-hp-bar"
          className={`${
            isCompactHud
              ? isNarrowPortrait
                ? 'w-[min(90vw,310px)] px-2 py-1 rounded-md'
                : 'w-[min(272px,calc(100vw-300px))] px-2 py-1 rounded-md'
              : 'w-[464px] px-2.5 py-1.5 rounded-lg'
          } bg-slate-950/94 border border-slate-700/90 shadow-lg`}
        >
          <div
            className={`flex items-center justify-between font-display font-bold text-white ${
              isCompactHud ? 'text-[9.5px] mb-0.5' : 'text-[11px] mb-1'
            }`}
          >
            <div className="flex items-center gap-1 truncate">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: FIGHTER_ACCENT_HEX[equippedFighterId] }}
              />
              <span className="truncate">{fighterSpec.name}</span>
              {myActor && (
                <span className="text-[9px] text-slate-400 font-mono-num">
                  M1 {(myActor.comboStep % 4) + 1}/4
                </span>
              )}
            </div>
            <span data-testid="tsb-hp-pct" className="font-mono-num text-rose-400 shrink-0">
              {Math.max(0, Math.round(hpPct))}% HP
            </span>
          </div>
          <div
            className={`w-full rounded-sm bg-slate-900 border border-slate-800 overflow-hidden ${
              isCompactHud ? 'h-2' : 'h-3'
            }`}
          >
            <div
              className="h-full bg-gradient-to-r from-rose-700 via-rose-600 to-red-500 transition-[width] duration-100"
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>

        {/* 4 Numbered TSB Skill Slots */}
        <div
          className={`grid grid-cols-4 ${
            isCompactHud
              ? isNarrowPortrait
                ? 'gap-1 w-[min(90vw,310px)]'
                : 'gap-1 w-[min(272px,calc(100vw-300px))]'
              : 'gap-2 w-[464px]'
          }`}
        >
          {skills.map((sk, idx) => {
            const cd = Math.max(0, cooldowns[idx] ?? 0);
            const onCd = cd > 0.05;
            const maxCd = Math.max(0.5, sk.cooldown || 6);
            const cdPct = onCd ? Math.max(0, Math.min(100, (cd / maxCd) * 100)) : 0;
            const slot = TSB_SKILL_SLOTS[idx];
            return (
              <button
                key={sk.slot}
                type="button"
                data-testid={`tsb-skill-${sk.slot}`}
                disabled={Boolean(myActor?.isKO)}
                onClick={() => {
                  if (hudEditMode) return;
                  soundEngine.unlock();
                  onCastAbility(slot);
                }}
                title={`${sk.name}: ${sk.shortDesc}`}
                className={`relative overflow-hidden ${
                  isCompactHud ? 'h-[38px] p-1 rounded-md' : 'h-[60px] p-1.5 rounded-lg'
                } border flex flex-col justify-between text-left transition cursor-pointer disabled:opacity-45 shadow-md ${
                  onCd
                    ? 'bg-slate-900/94 border-slate-700 text-slate-300'
                    : sk.isCounter
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-500 text-slate-950'
                    : sk.unblockable
                    ? 'bg-rose-950/95 hover:bg-rose-900 border-rose-500/85 text-white'
                    : 'bg-slate-950/94 hover:bg-slate-900 border-slate-600 text-white'
                }`}
              >
                <div className="relative z-10 flex items-center justify-between w-full gap-0.5">
                  <span
                    className={`rounded bg-white/15 font-mono-num font-bold ${
                      isCompactHud ? 'px-1 text-[8.5px]' : 'px-1.5 py-0.2 text-[10px]'
                    }`}
                  >
                    {sk.slot}
                  </span>
                  <span
                    className={`font-display font-bold uppercase tracking-tight truncate ${
                      isCompactHud ? 'text-[7.5px]' : 'text-[9px]'
                    }`}
                  >
                    {sk.isCounter
                      ? isCompactHud
                        ? 'CTR'
                        : 'COUNTER'
                      : sk.unblockable
                      ? isCompactHud
                        ? 'BRK'
                        : 'GUARD BRK'
                      : sk.hitsGrounded
                      ? isCompactHud
                        ? 'DWN'
                        : 'DOWNED'
                      : sk.isExtender
                      ? isCompactHud
                        ? 'EXT'
                        : 'EXTEND'
                      : `${sk.damage}%`}
                  </span>
                </div>
                <div
                  className={`relative z-10 font-display font-bold truncate ${
                    isCompactHud ? 'text-[8.5px] leading-none' : 'text-[10.5px] leading-[1.12]'
                  }`}
                >
                  {sk.name}
                </div>
                {onCd && (
                  <>
                    <div
                      data-testid={`tsb-skill-wipe-${sk.slot}`}
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 z-20 bg-slate-950/84 border-t border-amber-400/70 pointer-events-none transition-[height] duration-75"
                      style={{ height: `${cdPct}%` }}
                    />
                    <div
                      className={`absolute inset-0 z-30 flex items-center justify-center font-mono-num font-extrabold text-amber-300 pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
                        isCompactHud ? 'text-[11px]' : 'text-sm'
                      }`}
                    >
                      {cd.toFixed(1)}s
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. RIGHT-SIDE TOUCH CONTROLS (Positioned comfortably inward away from corners & independently customizable) */}
      {showTouchControls && (
        <>
          {/* Utility Pill Cluster: Debris + Emote */}
          <div
            onPointerDown={(e) => {
              beginHudDrag('utility', e);
            }}
            className={`fixed z-25 pointer-events-auto flex items-center gap-1.5 ${
              hudEditMode ? `p-1 rounded-lg ${editRingClass('utility')}` : ''
            }`}
            style={{
              left: `${utilityT.xPct}%`,
              top: `${utilityT.yPct}%`,
              transform: `translate(-50%, -50%) scale(${utilityT.scale})`,
              opacity: utilityT.opacity,
            }}
          >
            <button
              type="button"
              data-testid="tsb-debris-btn"
              onClick={() => {
                if (hudEditMode) return;
                soundEngine.play('uiClick');
                onThrowDebris();
              }}
              className={`h-7 px-2.5 rounded-lg border font-display font-bold text-[10px] cursor-pointer shadow-sm ${
                carryingDebris
                  ? 'bg-amber-400 border-amber-500 text-slate-950'
                  : 'bg-slate-900/92 border-slate-600 text-slate-100'
              }`}
              title="Pick Up or Throw Concrete Debris [E]"
            >
              {carryingDebris ? 'THROW' : 'DEBRIS'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (hudEditMode) return;
                soundEngine.play('uiClick');
                setEmoteWheelOpen((v) => !v);
                emoteWheelOpenRef.current = !emoteWheelOpenRef.current;
              }}
              className="h-7 w-8 rounded-lg bg-slate-900/92 border border-slate-600 text-slate-100 flex items-center justify-center cursor-pointer shadow-sm"
              title="Quick Emotes [Hold T]"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* BLOCK Button */}
          <button
            type="button"
            data-testid="tsb-touch-block"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (beginHudDrag('block', e)) return;
              onBlockHoldChange(true);
              onCastAbility(1);
            }}
            onPointerUp={() => !hudEditMode && onBlockHoldChange(false)}
            onPointerCancel={() => !hudEditMode && onBlockHoldChange(false)}
            style={{
              left: `${blockT.xPct}%`,
              top: `${blockT.yPct}%`,
              transform: `translate(-50%, -50%) scale(${blockT.scale})`,
              opacity: blockT.opacity,
            }}
            className={`fixed z-25 pointer-events-auto w-13 h-13 rounded-2xl border font-display font-bold text-[10px] flex flex-col items-center justify-center shadow-lg touch-none ${
              isBlocking
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : 'bg-slate-900/92 border-slate-500 text-white'
            } ${editRingClass('block')}`}
          >
            <Shield className="w-4 h-4" />
            <span>BLOCK</span>
          </button>

          {/* JUMP Button */}
          <button
            type="button"
            data-testid="tsb-touch-jump"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (beginHudDrag('jump', e)) return;
              jumpHeldRef.current = true;
              onJumpHeldChange(true);
              onJump();
            }}
            onPointerUp={() => {
              if (hudEditMode) return;
              jumpHeldRef.current = false;
              onJumpHeldChange(false);
            }}
            onPointerCancel={() => {
              if (hudEditMode) return;
              jumpHeldRef.current = false;
              onJumpHeldChange(false);
            }}
            style={{
              left: `${jumpT.xPct}%`,
              top: `${jumpT.yPct}%`,
              transform: `translate(-50%, -50%) scale(${jumpT.scale})`,
              opacity: jumpT.opacity,
            }}
            className={`fixed z-25 pointer-events-auto w-13 h-13 rounded-2xl bg-slate-900/92 border border-slate-500 text-white font-display font-bold text-[10px] flex flex-col items-center justify-center shadow-lg touch-none ${editRingClass('jump')}`}
          >
            <ArrowUp className="w-4 h-4" />
            <span>JUMP</span>
          </button>

          {/* DASH Button */}
          <button
            type="button"
            data-testid="tsb-touch-dash"
            onPointerDown={(e) => {
              e.stopPropagation();
              beginHudDrag('dash', e);
            }}
            onClick={() => {
              if (hudEditMode) return;
              onTsbDash(computeDashDirectionFromInputs());
            }}
            style={{
              left: `${dashT.xPct}%`,
              top: `${dashT.yPct}%`,
              transform: `translate(-50%, -50%) scale(${dashT.scale})`,
              opacity: dashT.opacity,
            }}
            className={`fixed z-25 pointer-events-auto w-13 h-13 rounded-2xl bg-slate-900/92 border border-amber-400/80 text-amber-300 font-display font-bold text-[10px] flex flex-col items-center justify-center shadow-lg touch-none ${editRingClass('dash')}`}
          >
            <Wind className="w-4 h-4" />
            <span>DASH</span>
          </button>

          {/* M1 Attack Button */}
          <button
            type="button"
            data-testid="tsb-touch-m1"
            onPointerDown={(e) => {
              e.stopPropagation();
              beginHudDrag('m1', e);
            }}
            onClick={() => {
              if (hudEditMode) return;
              onTsbM1(jumpHeldRef.current);
            }}
            style={{
              left: `${m1T.xPct}%`,
              top: `${m1T.yPct}%`,
              transform: `translate(-50%, -50%) scale(${m1T.scale})`,
              opacity: m1T.opacity,
            }}
            className={`fixed z-25 pointer-events-auto w-14 h-14 rounded-2xl bg-amber-400 border-2 border-amber-200 text-slate-950 font-display font-extrabold text-[11px] flex flex-col items-center justify-center shadow-xl touch-none ${editRingClass('m1')}`}
          >
            <Swords className="w-4 h-4" />
            <span>M1</span>
          </button>
        </>
      )}

      {/* Tiny Hidden Accessibility/Test Anchor for Dash CD Constant */}
      <span className="sr-only" data-evasive-max={TSB_DASH_CONFIG.evasiveCooldownSec}>
        <Crosshair className="w-0 h-0" />
        <Zap className="w-0 h-0" />
      </span>
    </div>
  );
});
