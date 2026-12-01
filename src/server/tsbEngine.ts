import type {
  AbilitySlot,
  ArenaActorState,
  CombatEvent,
  FighterId,
  MapId,
  ObstacleState,
  ProjectileState,
  RoomPlayer,
  RoomState,
  ServerMessage,
  SkinId,
  TsbDashSubType,
  TsbDebrisPropState,
  TsbDummyMode,
  TsbFrontDashStyle,
  TsbRosterEntry,
} from '../shared/gameData.ts';
import {
  FIGHTER_BY_ID,
  SKIN_ORDER,
  createInitialObstacleStates,
  getDamagePhase,
  getMapTerrainHeight,
  getObstacleSupportY,
  resolveObstacleCollisions,
} from '../shared/gameData.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';
import {
  TSB_AI_SPAWNS,
  TSB_BLACK_FLASH_CHAIN_WINDOW_SEC,
  TSB_BLACK_FLASH_HIT_STOP_MS,
  TSB_BLOCK_WALK_SPEED_MULT,
  TSB_DASH_CONFIG,
  TSB_DEBRIS_CONFIG,
  TSB_DEBRIS_SPAWNS,
  TSB_DOWNSLAM,
  TSB_DUMMY_SPAWNS,
  TSB_GUARD_BREAK_STUN_SEC,
  TSB_KILL_COIN_REWARD,
  TSB_M1_CHAIN_WINDOW_SEC,
  TSB_M1_HIT_STOP_SEC,
  TSB_M1_MICRO_STEP,
  TSB_M1_OBB,
  TSB_M1_PRE_BUFFER_SEC,
  TSB_M1_STEPS,
  TSB_M1_WALK_SLOW_MULT,
  TSB_MAX_HP,
  TSB_MINI_UPPERCUT,
  TSB_PLAYER_SPAWNS,
  TSB_RESPAWN_DELAY_SEC,
  TSB_ROOM_CODE,
  TSB_WALL_COMBO,
  TSB_WHIFF_BLOCK_LOCKOUT_SEC,
  computeSideDashCounterPosition,
  computeTsbCameraBasis,
  computeTsbSideDashSpeed,
  findNearestWallForCombo,
  getTsbSkillSpec,
  isTargetInsideForwardObb,
  resolveEmpoweredM1Tier,
  resolveTsbBlockOutcome,
  resolveTsbDashDirection,
  stepTsbGroundedVelocity,
  type TsbDashDirection,
} from '../game/tsbLogic.ts';

export interface TsbPendingM1Swing {
  step: 1 | 2 | 3 | 4;
  windupRemaining: number;
  activeRemaining: number;
  isDownslam: boolean;
  isMiniUppercut: boolean;
  hitIds: Set<string>;
  hitAny: boolean;
  debugEmitted: boolean;
}

export interface TsbActor extends ArenaActorState {
  moveX: number;
  moveZ: number;
  aimYaw: number;
  aimPitch: number;
  jumpHeld?: boolean;
  shiftLock?: boolean;
  dashDir?: 'front' | 'back' | 'left' | 'right' | 'evasive';
  tsbDashSubType?: TsbDashSubType | null;
  tsbDashStage?: 1 | 2;
  tsbBackRollStage2Triggered?: boolean;
  tsbPureCartwheelStage2Triggered?: boolean;
  tsbFrontDashStyle?: TsbFrontDashStyle;
  tsbM1SlowdownActive?: boolean;
  pendingM1Swing?: TsbPendingM1Swing | null;
  pendingM1BufferTimer?: number;
  pendingM1JumpHeld?: boolean;
  tsbHitStopTimer?: number;
  dashMoveX?: number;
  dashMoveZ?: number;
  dashSpeed?: number;
  dashRecoilTimer?: number;
  postGetupGraceTimer?: number;
  lastDamagedAt: number;
  lastDamagedBy?: string | null;
  lastM1At: number;
  lastHitAt: number;
  iframeTimer: number;
  parryStartedAt: number;
  prevBlockHeld: boolean;
  windupTriggered: boolean;
  landedCurrentAction: boolean;
  targetId: string | null;
  botScanTimer?: number;
  botTargetId?: string | null;
  botStrafeDir?: number;
  botDecisionTimer?: number;
  skillLockTimer?: number;
  activeCounterOwnerHitIds?: Set<string>;
}

export interface TsbRoomState {
  roomCode: string;
  hostId: string;
  phase: RoomState['phase'];
  mapId: MapId;
  gameMode: 'tsb_battlegrounds';
  isSoloPractice: boolean;
  isTrainingMode: boolean;
  trainingConfig: { dummyEnabled: boolean; zeroCooldowns: boolean };
  countdown: number;
  matchTime: number;
  roundNumber: number;
  winsToWin: number;
  roundWinnerId: string | null;
  winnerId: string | null;
  mapVotes: Record<string, MapId>;
  mapVotePool: MapId[];
  mapVoteRemaining: number;
  mapVoteContext: 'initial' | 'nextRound';
  players: Array<RoomPlayer & { reconnectToken: string; disconnectedAt: number | null }>;
  actors: TsbActor[];
  obstacles: ObstacleState[];
  obstaclesDirty: boolean;
  projectiles: Array<
    ProjectileState & {
      age: number;
      maxAge: number;
      maxRange?: number;
      damage: number;
      knockback: number;
      hitstunSec: number;
      unblockable: boolean;
      hitsGrounded: boolean;
      hitIds: Set<string>;
      isDebris?: boolean;
    }
  >;
  tsbDebris: Array<TsbDebrisPropState & { respawnTimer: number; homeX: number; homeY: number; homeZ: number }>;
  tsbDummyMode: TsbDummyMode;
  tsbAiCount: number;
  tsbDelayedHits: Array<{ remaining: number; run: () => void }>;
}

export interface TsbHostHelpers {
  makeId: (prefix: string) => string;
  pushEvent: (room: TsbRoomState, ev: Omit<CombatEvent, 'id' | 't'>) => void;
  damageObstacle: (
    room: TsbRoomState,
    obs: ObstacleState,
    dmg: number,
    hitX: number,
    hitY: number,
    hitZ: number,
    colorHex: number
  ) => void;
  sendToPlayer: (playerId: string, msg: ServerMessage) => void;
  broadcastRoomState: (room: TsbRoomState) => void;
  broadcastPresence: () => void;
}

const GRAVITY = 28.0;
const BASE_TSB_SPEED = 10.6;
const ARENA_RADIUS = 44;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeDummyActor(room: TsbRoomState, spec: (typeof TSB_DUMMY_SPAWNS)[number], slotIdx: number): TsbActor {
  const groundY = getObstacleSupportY(room.mapId, spec.x, 0.5, spec.z, 0.45, room.obstacles);
  return {
    playerId: spec.id,
    slotIndex: slotIdx,
    name: spec.name,
    fighterId: spec.fighterId,
    skinId: 'classic',
    isBot: true,
    isDummy: true,
    x: spec.x,
    y: groundY,
    z: spec.z,
    vx: 0,
    yVel: 0,
    vz: 0,
    grounded: true,
    rotY: spec.rotY,
    hp: TSB_MAX_HP,
    maxHp: TSB_MAX_HP,
    mana: 0,
    maxMana: 100,
    stamina: 100,
    maxStamina: 100,
    stagger: 0,
    isStunned: false,
    isOverdrive: false,
    passiveStacks: 0,
    counterFlowActive: false,
    comboCount: 0,
    comboStep: 0,
    m1Variant: 'light',
    grabCooldown: 0,
    damagePhase: 'NORMAL',
    actionState: 'idle',
    abilitySlot: null,
    actionTimer: 0,
    actionDuration: 0,
    whiffTimer: 0,
    cooldowns: [0, 0, 0, 0, 0, 0, 0, 0],
    dashCooldown: 0,
    dashMaxCooldown: 2,
    dashCharges: 1,
    dashMaxCharges: 1,
    dashRechargeRemaining: 0,
    shieldActive: false,
    parryWindow: false,
    blockHeld: false,
    awakened: false,
    isKO: false,
    koTime: null,
    koStyle: 'collapse',
    wins: 0,
    kills: 0,
    deaths: 0,
    parryCount: 0,
    damageDealt: 0,
    domainGauge: 0,
    moveX: 0,
    moveZ: 0,
    aimYaw: spec.rotY,
    aimPitch: 0,
    lastDamagedAt: -10,
    lastDamagedBy: null,
    lastM1At: -10,
    lastHitAt: -10,
    iframeTimer: 0,
    parryStartedAt: -10,
    prevBlockHeld: false,
    windupTriggered: false,
    landedCurrentAction: false,
    targetId: null,
    tsbHitstunTimer: 0,
    tsbRagdollTimer: 0,
    tsbRollTimer: 0,
    tsbEvasiveCooldown: 0,
    tsbEvasiveMaxCooldown: TSB_DASH_CONFIG.evasiveCooldownSec,
    tsbFrontBackDashCooldown: 0,
    tsbSideDashCooldown: 0,
    tsbWallComboCooldown: 0,
    tsbWallComboWindowTimer: 0,
    tsbWallComboTargetId: null,
    tsbGuardBreakTimer: 0,
    tsbWhiffBlockLockoutTimer: 0,
    tsbCritReady: false,
    tsbBlackFlashWindowTimer: 0,
    tsbBlackFlashReady: false,
    tsbCounterWindowTimer: 0,
    tsbRespawnTimer: 0,
    tsbKillStreak: 0,
    tsbCarryingDebris: false,
    tsbDummyMode: room.tsbDummyMode,
    tsbDummyComboHits: 0,
    tsbDummyComboDmg: 0,
    tsbDummyResetTimer: 0,
    tsbCooldowns: [0, 0, 0, 0],
  };
}

export function createTsbActor(
  room: TsbRoomState,
  player: Pick<RoomPlayer, 'playerId' | 'slotIndex' | 'name' | 'fighterId' | 'skinId' | 'isBot'>,
  x: number,
  z: number,
  rotY: number
): TsbActor {
  const groundY = getObstacleSupportY(room.mapId, x, 0.5, z, 0.45, room.obstacles);
  return {
    playerId: player.playerId,
    slotIndex: player.slotIndex,
    name: player.name,
    fighterId: player.fighterId,
    skinId: player.skinId ?? 'classic',
    isBot: player.isBot,
    isDummy: false,
    x,
    y: groundY,
    z,
    vx: 0,
    yVel: 0,
    vz: 0,
    grounded: true,
    rotY,
    hp: TSB_MAX_HP,
    maxHp: TSB_MAX_HP,
    mana: 100,
    maxMana: 100,
    stamina: 100,
    maxStamina: 100,
    stagger: 0,
    isStunned: false,
    isOverdrive: false,
    passiveStacks: 0,
    counterFlowActive: false,
    comboCount: 0,
    comboStep: 0,
    m1Variant: 'light',
    grabCooldown: 0,
    damagePhase: 'NORMAL',
    actionState: 'idle',
    abilitySlot: null,
    actionTimer: 0,
    actionDuration: 0,
    whiffTimer: 0,
    cooldowns: [0, 0, 0, 0, 0, 0, 0, 0],
    dashCooldown: 0,
    dashMaxCooldown: TSB_DASH_CONFIG.frontBackCooldownSec,
    dashCharges: 1,
    dashMaxCharges: 1,
    dashRechargeRemaining: 0,
    shieldActive: false,
    parryWindow: false,
    blockHeld: false,
    awakened: false,
    isKO: false,
    koTime: null,
    koStyle: FIGHTER_BY_ID[player.fighterId].koStyle,
    wins: 0,
    kills: 0,
    deaths: 0,
    parryCount: 0,
    damageDealt: 0,
    domainGauge: 0,
    moveX: 0,
    moveZ: 0,
    aimYaw: rotY,
    aimPitch: -0.25,
    jumpHeld: false,
    shiftLock: false,
    dashRecoilTimer: 0,
    postGetupGraceTimer: 0,
    lastDamagedAt: -10,
    lastDamagedBy: null,
    lastM1At: -10,
    lastHitAt: -10,
    iframeTimer: 0,
    parryStartedAt: -10,
    prevBlockHeld: false,
    windupTriggered: false,
    landedCurrentAction: false,
    targetId: null,
    tsbHitstunTimer: 0,
    tsbRagdollTimer: 0,
    tsbRollTimer: 0,
    tsbEvasiveCooldown: 0,
    tsbEvasiveMaxCooldown: TSB_DASH_CONFIG.evasiveCooldownSec,
    tsbFrontBackDashCooldown: 0,
    tsbSideDashCooldown: 0,
    tsbWallComboCooldown: 0,
    tsbWallComboWindowTimer: 0,
    tsbWallComboTargetId: null,
    tsbGuardBreakTimer: 0,
    tsbWhiffBlockLockoutTimer: 0,
    tsbCritReady: false,
    tsbBlackFlashWindowTimer: 0,
    tsbBlackFlashReady: false,
    tsbCounterWindowTimer: 0,
    tsbRespawnTimer: 0,
    tsbKillStreak: 0,
    tsbCarryingDebris: false,
    tsbCooldowns: [0, 0, 0, 0],
    tsbFrontDashStyle: 'cartwheel_punch',
    tsbDashSubType: null,
    tsbDashStage: 1,
    tsbM1SlowdownActive: false,
    pendingM1Swing: null,
    pendingM1BufferTimer: 0,
    tsbHitStopTimer: 0,
  };
}

export function initializeTsbRoomState(): TsbRoomState {
  const obstacles = createInitialObstacleStates('tsb_arena', 777);
  const room: TsbRoomState = {
    roomCode: TSB_ROOM_CODE,
    hostId: 'tsb-server',
    phase: 'combat',
    mapId: 'tsb_arena',
    gameMode: 'tsb_battlegrounds',
    isSoloPractice: false,
    isTrainingMode: false,
    trainingConfig: { dummyEnabled: true, zeroCooldowns: false },
    countdown: 0,
    matchTime: 0,
    roundNumber: 1,
    winsToWin: 999,
    roundWinnerId: null,
    winnerId: null,
    mapVotes: {},
    mapVotePool: [],
    mapVoteRemaining: 0,
    mapVoteContext: 'initial',
    players: [],
    actors: [],
    obstacles,
    obstaclesDirty: true,
    projectiles: [],
    tsbDebris: TSB_DEBRIS_SPAWNS.map((d) => {
      const y = getObstacleSupportY('tsb_arena', d.x, 0.5, d.z, 0.25, obstacles) + 0.35;
      return {
        id: d.id,
        x: d.x,
        y,
        z: d.z,
        homeX: d.x,
        homeY: y,
        homeZ: d.z,
        active: true,
        carrierId: null,
        respawnTimer: 0,
      };
    }),
    tsbDummyMode: 'idle',
    tsbAiCount: 0,
    tsbDelayedHits: [],
  };

  TSB_DUMMY_SPAWNS.forEach((sp, i) => {
    room.actors.push(makeDummyActor(room, sp, 100 + i));
  });

  return room;
}

export function pickSafeTsbSpawn(room: TsbRoomState): { x: number; z: number; rotY: number } {
  const combatActors = room.actors.filter((a) => !a.isKO && !a.isDummy);
  const referenceActors = combatActors.length > 0 ? combatActors : room.actors.filter((a) => !a.isKO);
  let best = TSB_PLAYER_SPAWNS[0];
  if (combatActors.length > 0) {
    let bestMinDist = -1;
    for (const sp of TSB_PLAYER_SPAWNS) {
      let minDist = 999;
      for (const a of referenceActors) {
        const d = Math.hypot(a.x - sp.x, a.z - sp.z);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        best = sp;
      }
    }
  }
  const safe = resolveObstacleCollisions(room.mapId, best.x, 0, best.z, 0.65, room.obstacles);
  return { x: safe.x, z: safe.z, rotY: best.rotY };
}

export function getTsbRoster(room: TsbRoomState): TsbRosterEntry[] {
  const entries: TsbRosterEntry[] = [];
  for (const p of room.players) {
    if (!p.connected) continue;
    const actor = room.actors.find((a) => a.playerId === p.playerId);
    entries.push({
      playerId: p.playerId,
      name: p.name,
      fighterId: actor?.fighterId ?? p.fighterId,
      killStreak: actor?.tsbKillStreak ?? 0,
      kills: actor?.kills ?? 0,
      isBot: false,
    });
  }
  for (const a of room.actors) {
    if (a.isBot && !a.isDummy) {
      entries.push({
        playerId: a.playerId,
        name: a.name,
        fighterId: a.fighterId,
        killStreak: a.tsbKillStreak ?? 0,
        kills: a.kills,
        isBot: true,
      });
    }
  }
  return entries;
}

export function syncTsbAiCount(room: TsbRoomState, rawCount: number, helpers: TsbHostHelpers): void {
  const count = clamp(Math.round(rawCount), 0, 4);
  room.tsbAiCount = count;
  // Remove excess bots
  const currentBots = room.actors.filter((a) => a.isBot && !a.isDummy);
  if (currentBots.length > count) {
    const removeIds = new Set(currentBots.slice(count).map((b) => b.playerId));
    room.actors = room.actors.filter((a) => !removeIds.has(a.playerId));
  }
  // Add missing bots
  const existingCount = room.actors.filter((a) => a.isBot && !a.isDummy).length;
  for (let i = existingCount; i < count; i++) {
    const sp = TSB_AI_SPAWNS[i % TSB_AI_SPAWNS.length];
    const safe = resolveObstacleCollisions(room.mapId, sp.x, 0, sp.z, 0.65, room.obstacles);
    const botId = `tsb-ai-${i + 1}`;
    const bot = createTsbActor(
      room,
      {
        playerId: botId,
        slotIndex: 50 + i,
        name: sp.name,
        fighterId: sp.fighterId,
        skinId: 'classic',
        isBot: true,
      },
      safe.x,
      safe.z,
      sp.rotY
    );
    room.actors.push(bot);
  }
  helpers.broadcastPresence();
}

export function setTsbDummyMode(room: TsbRoomState, mode: TsbDummyMode): void {
  room.tsbDummyMode = mode;
  for (const a of room.actors) {
    if (a.isDummy) {
      a.tsbDummyMode = mode;
      a.blockHeld = mode === 'auto_block';
      a.shieldActive = mode === 'auto_block' && (a.tsbGuardBreakTimer ?? 0) <= 0;
    }
  }
}

export function switchTsbCharacter(
  room: TsbRoomState,
  actor: TsbActor,
  player: RoomPlayer,
  fighterId: FighterId,
  skinId: SkinId | undefined,
  helpers: TsbHostHelpers
): boolean {
  if (!FIGHTER_BY_ID[fighterId]) return false;
  if (
    actor.isKO ||
    (actor.tsbHitstunTimer ?? 0) > 0.02 ||
    (actor.tsbRagdollTimer ?? 0) > 0.02 ||
    (actor.tsbRollTimer ?? 0) > 0.02 ||
    (actor.tsbGuardBreakTimer ?? 0) > 0.02
  ) {
    helpers.sendToPlayer(player.playerId, {
      type: 'room:error',
      message: 'Cannot switch characters while in hitstun or ragdolled.',
    });
    return false;
  }

  const nextSkin: SkinId = skinId && SKIN_ORDER.includes(skinId) ? skinId : player.skinId;
  player.fighterId = fighterId;
  player.skinId = nextSkin;
  actor.fighterId = fighterId;
  actor.skinId = nextSkin;
  actor.koStyle = FIGHTER_BY_ID[fighterId].koStyle;
  actor.hp = TSB_MAX_HP;
  actor.maxHp = TSB_MAX_HP;
  actor.damagePhase = 'NORMAL';
  actor.tsbCooldowns = [0, 0, 0, 0];
  actor.cooldowns = [0, 0, 0, 0, 0, 0, 0, 0];
  actor.tsbFrontBackDashCooldown = 0;
  actor.tsbSideDashCooldown = 0;
  actor.tsbEvasiveCooldown = 0;
  actor.tsbWallComboCooldown = 0;
  actor.tsbWallComboWindowTimer = 0;
  actor.tsbWallComboTargetId = null;
  actor.tsbCritReady = false;
  actor.tsbBlackFlashReady = false;
  actor.tsbBlackFlashWindowTimer = 0;
  actor.tsbCounterWindowTimer = 0;
  actor.comboStep = 0;
  actor.comboCount = 0;
  actor.actionState = 'idle';
  actor.actionTimer = 0;
  actor.vx = 0;
  actor.vz = 0;
  actor.yVel = 0;

  const spawn = pickSafeTsbSpawn(room);
  actor.x = spawn.x;
  actor.z = spawn.z;
  actor.y = getObstacleSupportY(room.mapId, spawn.x, 0.5, spawn.z, 0.45, room.obstacles);
  actor.rotY = spawn.rotY;
  actor.iframeTimer = 0.65;

  helpers.pushEvent(room, {
    kind: 'cast',
    attackerId: actor.playerId,
    fighterId,
    skinId: nextSkin,
    x: actor.x,
    y: actor.y + 1.1,
    z: actor.z,
    colorHex: resolveSkinVfxPalette(fighterId, nextSkin).primaryHex,
    callout: `SWITCHED TO ${FIGHTER_BY_ID[fighterId].name}`,
  });
  helpers.broadcastRoomState(room);
  helpers.broadcastPresence();
  return true;
}

function isActorBusyInAction(actor: TsbActor): boolean {
  return (
    actor.isKO ||
    (actor.tsbHitstunTimer ?? 0) > 0 ||
    (actor.tsbRagdollTimer ?? 0) > 0 ||
    (actor.tsbRollTimer ?? 0) > 0 ||
    (actor.tsbGuardBreakTimer ?? 0) > 0 ||
    (actor.dashRecoilTimer ?? 0) > 0 ||
    (actor.tsbCounterWindowTimer ?? 0) > 0
  );
}

function clearActorBlockState(actor: TsbActor): void {
  actor.shieldActive = false;
  actor.parryWindow = false;
  actor.blockHeld = false;
}

function resetVictimDefenses(target: TsbActor): void {
  target.shieldActive = false;
  target.parryWindow = false;
  target.tsbCounterWindowTimer = 0;
  target.pendingM1Swing = null;
  target.pendingM1BufferTimer = 0;
  target.tsbM1SlowdownActive = false;
  if (target.actionState === 'counter_stance' || target.actionState === 'guard') {
    target.actionState = 'idle';
    target.actionTimer = 0;
  }
}

function applyTsbDamage(
  room: TsbRoomState,
  attacker: TsbActor | null,
  target: TsbActor,
  damage: number,
  helpers: TsbHostHelpers,
  isCrit = false,
  callout?: string
): void {
  if (target.isKO) return;
  const actualDamage = Math.max(0, Number(damage.toFixed(1)));
  if (attacker) {
    attacker.damageDealt += actualDamage;
    if (room.matchTime - attacker.lastHitAt <= 2.4) {
      attacker.comboCount += 1;
    } else {
      attacker.comboCount = 1;
    }
    attacker.lastHitAt = room.matchTime;
  }

  target.lastDamagedAt = room.matchTime;
  if (attacker) target.lastDamagedBy = attacker.playerId;

  if (target.isDummy) {
    target.hp = Math.max(1, Number((target.hp - actualDamage).toFixed(1)));
    target.tsbDummyComboHits = (target.tsbDummyComboHits ?? 0) + 1;
    target.tsbDummyComboDmg = Number(((target.tsbDummyComboDmg ?? 0) + actualDamage).toFixed(1));
    target.tsbDummyResetTimer = 2.6;
  } else {
    target.hp = Math.max(0, Number((target.hp - actualDamage).toFixed(1)));
  }
  target.damagePhase = getDamagePhase(target.hp, target.maxHp, target.isKO);

  if (target.hp <= 0 && !target.isDummy) {
    target.isKO = true;
    target.koTime = room.matchTime;
    target.koCause = isCrit ? 'parry' : 'normal';
    target.koByFighterId = attacker?.fighterId;
    target.actionState = 'ko';
    target.actionTimer = TSB_RESPAWN_DELAY_SEC;
    target.actionDuration = TSB_RESPAWN_DELAY_SEC;
    target.tsbRespawnTimer = TSB_RESPAWN_DELAY_SEC;
    target.tsbKillStreak = 0;
    target.deaths = (target.deaths ?? 0) + 1;
    target.tsbCarryingDebris = false;
    clearActorBlockState(target);

    if (attacker && attacker.playerId !== target.playerId) {
      attacker.kills += 1;
      attacker.tsbKillStreak = (attacker.tsbKillStreak ?? 0) + 1;
      const killerPlayer = room.players.find((p) => p.playerId === attacker.playerId);
      if (killerPlayer) {
        killerPlayer.wins += 1;
        helpers.sendToPlayer(killerPlayer.playerId, {
          type: 'tsb:coinReward',
          coins: TSB_KILL_COIN_REWARD,
          reason: `KO ${target.name}`,
        });
      }
      helpers.broadcastPresence();
    }

    helpers.pushEvent(room, {
      kind: 'ko',
      attackerId: attacker?.playerId,
      targetId: target.playerId,
      fighterId: attacker?.fighterId ?? target.fighterId,
      skinId: attacker?.skinId ?? target.skinId,
      x: target.x,
      y: target.y + 1.0,
      z: target.z,
      colorHex: attacker
        ? resolveSkinVfxPalette(attacker.fighterId, attacker.skinId).primaryHex
        : 0xef4444,
      koStyle: target.koStyle,
      koCause: target.koCause,
      callout: callout ?? (attacker ? `${attacker.name.toUpperCase()} KO'D ${target.name.toUpperCase()}!` : undefined),
      hitStopMs: 85,
    });
  }
}

function tryTriggerDefenderCounter(
  room: TsbRoomState,
  attacker: TsbActor,
  target: TsbActor,
  helpers: TsbHostHelpers
): boolean {
  if ((target.tsbCounterWindowTimer ?? 0) <= 0) return false;
  // STRICT: Only JM and Khen have counters!
  if (target.fighterId !== 'jm' && target.fighterId !== 'khen') return false;

  const spec = getTsbSkillSpec(target.fighterId, 4);
  if (!spec.isCounter) return false;

  target.tsbCounterWindowTimer = 0;
  target.actionState = 'skill';
  target.actionTimer = 0.34;
  target.actionDuration = 0.34;
  target.iframeTimer = Math.max(target.iframeTimer, 0.42);
  target.tsbCooldowns = target.tsbCooldowns ?? [0, 0, 0, 0];
  target.tsbCooldowns[3] = spec.cooldown;

  // Blink cleanly behind attacker
  const behindX = attacker.x - Math.sin(attacker.rotY) * 1.75;
  const behindZ = attacker.z - Math.cos(attacker.rotY) * 1.75;
  const safe = resolveObstacleCollisions(room.mapId, behindX, target.y, behindZ, 0.45, room.obstacles);
  target.x = safe.x;
  target.z = safe.z;
  target.rotY = Math.atan2(attacker.x - target.x, attacker.z - target.z);

  const pal = resolveSkinVfxPalette(target.fighterId, target.skinId);
  const dx = attacker.x - target.x;
  const dz = attacker.z - target.z;
  const dist = Math.max(0.01, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;

  // Counter interrupts attacker cleanly
  clearActorBlockState(attacker);
  attacker.actionState = target.fighterId === 'jm' ? 'ragdoll' : 'stagger';
  attacker.actionTimer = target.fighterId === 'jm' ? (spec.ragdollSec ?? 1.8) : spec.hitstunSec;
  attacker.actionDuration = attacker.actionTimer;
  if (target.fighterId === 'jm') {
    attacker.tsbRagdollTimer = spec.ragdollSec ?? 1.8;
    attacker.tsbHitstunTimer = 0;
    attacker.yVel = 6.4;
    attacker.grounded = false;
  } else {
    attacker.tsbHitstunTimer = spec.hitstunSec;
  }
  attacker.vx = dirX * spec.knockback;
  attacker.vz = dirZ * spec.knockback;

  helpers.pushEvent(room, {
    kind: 'parry',
    attackerId: target.playerId,
    targetId: attacker.playerId,
    fighterId: target.fighterId,
    skinId: target.skinId,
    x: attacker.x,
    y: attacker.y + 1.2,
    z: attacker.z,
    dirX,
    dirZ,
    colorHex: pal.primaryHex,
    damage: spec.damage,
    isCounter: true,
    hitStopMs: 120,
    callout: `${spec.name.toUpperCase()}!`,
  });

  applyTsbDamage(room, target, attacker, spec.damage, helpers, true);
  return true;
}

function resolveAttackAgainstTarget(
  room: TsbRoomState,
  attacker: TsbActor,
  target: TsbActor,
  opts: {
    baseDamage: number;
    hitstunSec: number;
    ragdollSec?: number;
    rollSec?: number;
    knockback: number;
    launchYVel?: number;
    unblockable: boolean;
    hitsGrounded: boolean;
    isM1OrDash: boolean;
    isEmpoweredEligible: boolean;
    bypassPostGetupGrace?: boolean;
    checkWallAfter?: boolean;
    tagLabel?: string;
    onBlocked?: () => void;
    onHit?: (empoweredTier: 'normal' | 'crit' | 'black_flash') => void;
  },
  helpers: TsbHostHelpers
): 'hit' | 'blocked' | 'perfect_block' | 'countered' | 'immune' {
  if (target.isKO || target.iframeTimer > 0) return 'immune';

  // Grounded / Ragdolled filter
  if ((target.tsbRagdollTimer ?? 0) > 0 && !opts.hitsGrounded) {
    return 'immune';
  }
  // Post-Getup Stun Immunity (0.5s after natural getup), bypassed by Front Dash
  if ((target.postGetupGraceTimer ?? 0) > 0 && !opts.bypassPostGetupGrace) {
    return 'immune';
  }

  // Counter stance check first!
  if (tryTriggerDefenderCounter(room, attacker, target, helpers)) {
    return 'countered';
  }

  // Dummy Auto-Block support
  const isTargetBlocking = Boolean(
    target.shieldActive ||
      target.blockHeld ||
      (target.isDummy && target.tsbDummyMode === 'auto_block' && (target.tsbGuardBreakTimer ?? 0) <= 0)
  );

  const blockOutcome = resolveTsbBlockOutcome({
    defenderBlocking: isTargetBlocking,
    defenderX: target.x,
    defenderZ: target.z,
    defenderRotY: target.rotY,
    attackerX: attacker.x,
    attackerZ: attacker.z,
    unblockable: opts.unblockable,
    isM1OrDash: opts.isM1OrDash,
    blockStartedAtSec: target.parryStartedAt,
    nowSec: room.matchTime,
  });

  const dx = target.x - attacker.x;
  const dz = target.z - attacker.z;
  const d = Math.max(0.01, Math.hypot(dx, dz));
  const dirX = dx / d;
  const dirZ = dz / d;
  const pal = resolveSkinVfxPalette(attacker.fighterId, attacker.skinId);

  if (blockOutcome === 'perfect_block') {
    target.parryCount += 1;
    target.tsbCritReady = true;
    if ((target.tsbBlackFlashWindowTimer ?? 0) > 0) {
      target.tsbBlackFlashReady = true;
      target.tsbBlackFlashWindowTimer = 0;
    }
    helpers.pushEvent(room, {
      kind: 'parry',
      attackerId: target.playerId,
      targetId: attacker.playerId,
      fighterId: target.fighterId,
      skinId: target.skinId,
      x: target.x,
      y: target.y + 1.2,
      z: target.z,
      dirX: -dirX,
      dirZ: -dirZ,
      colorHex: 0xfacc15,
      hitStopMs: 85,
      callout: target.tsbBlackFlashReady ? 'PERFECT BLOCK — BLACK FLASH READY!' : 'PERFECT BLOCK — CRIT READY!',
    });
    opts.onBlocked?.();
    return 'perfect_block';
  }

  if (blockOutcome === 'blocked') {
    target.vx = dirX * Math.min(4.2, opts.knockback * 0.45);
    target.vz = dirZ * Math.min(4.2, opts.knockback * 0.45);
    helpers.pushEvent(room, {
      kind: 'block',
      attackerId: target.playerId,
      targetId: attacker.playerId,
      fighterId: target.fighterId,
      skinId: target.skinId,
      x: target.x,
      y: target.y + 1.1,
      z: target.z,
      dirX,
      dirZ,
      colorHex: 0x94a3b8,
    });
    opts.onBlocked?.();
    return 'blocked';
  }

  // Either unblocked OR Guard-Broken (unblockable / backstab)!
  const guardBroken =
    blockOutcome === 'guard_broken_skill' || blockOutcome === 'guard_broken_backstab';

  if (guardBroken) {
    resetVictimDefenses(target);
    target.tsbGuardBreakTimer = TSB_GUARD_BREAK_STUN_SEC;
    target.tsbHitstunTimer = Math.max(opts.hitstunSec, TSB_GUARD_BREAK_STUN_SEC);
  }

  const tierRes = resolveEmpoweredM1Tier({
    baseDamage: opts.baseDamage,
    critReady: Boolean(attacker.tsbCritReady),
    blackFlashReady: Boolean(attacker.tsbBlackFlashReady),
    isM1OrUppercutOrDownslam: opts.isEmpoweredEligible,
  });

  if (tierRes.consumedCrit) {
    attacker.tsbCritReady = false;
    attacker.tsbBlackFlashWindowTimer = TSB_BLACK_FLASH_CHAIN_WINDOW_SEC;
  }
  if (tierRes.consumedBlackFlash) {
    attacker.tsbBlackFlashReady = false;
    attacker.tsbBlackFlashWindowTimer = 0;
  }

  const finalDamage = tierRes.damage;
  const isBlackFlash = tierRes.tier === 'black_flash';
  const isCrit = tierRes.tier === 'crit' || isBlackFlash || guardBroken;

  resetVictimDefenses(target);

  if (opts.rollSec && opts.rollSec > 0) {
    target.tsbRollTimer = opts.rollSec;
    target.tsbRagdollTimer = opts.rollSec;
    target.tsbHitstunTimer = 0;
    target.actionState = 'roll';
    target.actionTimer = opts.rollSec;
    target.actionDuration = opts.rollSec;
  } else if (opts.ragdollSec && opts.ragdollSec > 0) {
    target.tsbRagdollTimer = opts.ragdollSec;
    target.tsbRollTimer = 0;
    target.tsbHitstunTimer = 0;
    target.actionState = 'ragdoll';
    target.actionTimer = opts.ragdollSec;
    target.actionDuration = opts.ragdollSec;
  } else {
    const stunDur = guardBroken ? Math.max(opts.hitstunSec, TSB_GUARD_BREAK_STUN_SEC) : opts.hitstunSec;
    target.tsbHitstunTimer = Math.max(target.tsbHitstunTimer ?? 0, stunDur);
    target.actionState = opts.launchYVel && opts.launchYVel > 6 ? 'uppercut_launch' : 'stagger';
    target.actionTimer = stunDur;
    target.actionDuration = stunDur;
  }

  const kbScale = isBlackFlash ? Math.max(opts.knockback, 14.0) : opts.knockback;
  target.vx = dirX * kbScale;
  target.vz = dirZ * kbScale;
  if (opts.launchYVel !== undefined) {
    target.yVel = opts.launchYVel;
    target.grounded = opts.launchYVel <= 0 ? target.grounded : false;
  } else if ((opts.ragdollSec ?? 0) > 0) {
    target.yVel = Math.max(target.yVel, 4.8);
    target.grounded = false;
  }

  if (isBlackFlash) {
    helpers.pushEvent(room, {
      kind: 'lightning',
      attackerId: attacker.playerId,
      targetId: target.playerId,
      fighterId: attacker.fighterId,
      skinId: attacker.skinId,
      x: target.x,
      y: target.y + 1.25,
      z: target.z,
      dirX,
      dirZ,
      colorHex: 0xdc2626,
      damage: finalDamage,
      isCrit: true,
      hitStopMs: TSB_BLACK_FLASH_HIT_STOP_MS,
      callout: 'BLACK FLASH!',
    });
  } else {
    helpers.pushEvent(room, {
      kind: 'hit',
      attackerId: attacker.playerId,
      targetId: target.playerId,
      fighterId: attacker.fighterId,
      skinId: attacker.skinId,
      x: target.x,
      y: target.y + 1.15,
      z: target.z,
      dirX,
      dirZ,
      colorHex: guardBroken ? 0xf59e0b : tierRes.tier === 'crit' ? 0xfacc15 : pal.primaryHex,
      damage: finalDamage,
      isCrit,
      isBackstab: blockOutcome === 'guard_broken_backstab',
      hitStopMs: isCrit ? 90 : 32,
      callout:
        guardBroken
          ? 'GUARD BREAK!'
          : tierRes.tier === 'crit'
          ? 'CRIT! (PERFECT BLOCK NEXT FOR BLACK FLASH)'
          : opts.tagLabel,
    });
  }

  applyTsbDamage(room, attacker, target, finalDamage, helpers, isCrit);

  // Check if knockback sends target near a wall to open Wall Combo window!
  if (opts.checkWallAfter && !target.isKO) {
    const checkX = target.x + dirX * 1.4;
    const checkZ = target.z + dirZ * 1.4;
    const wallHit = findNearestWallForCombo(
      checkX,
      Math.max(0, target.y),
      checkZ,
      room.obstacles,
      ARENA_RADIUS
    );
    if (wallHit.hitWall && (attacker.tsbWallComboCooldown ?? 0) <= 0) {
      attacker.tsbWallComboWindowTimer = TSB_WALL_COMBO.triggerWindowSec;
      attacker.tsbWallComboTargetId = target.playerId;
      helpers.pushEvent(room, {
        kind: 'shockwave',
        attackerId: attacker.playerId,
        targetId: target.playerId,
        x: target.x,
        y: target.y + 1.2,
        z: target.z,
        colorHex: 0x38bdf8,
        callout: 'WALL HIT! [W+Q] WALL COMBO!',
      });
    }
  }

  opts.onHit?.(tierRes.tier);
  return 'hit';
}

function startTsbM1Swing(
  room: TsbRoomState,
  actor: TsbActor,
  jumpHeld: boolean,
  helpers: TsbHostHelpers
): void {
  clearActorBlockState(actor);
  if (actor.shiftLock) {
    actor.rotY = actor.aimYaw;
  } else if (Math.hypot(actor.moveX, actor.moveZ) > 0.15) {
    actor.rotY = Math.atan2(actor.moveX, actor.moveZ);
  }

  if (room.matchTime - actor.lastM1At <= TSB_M1_CHAIN_WINDOW_SEC) {
    actor.comboStep = ((actor.comboStep % 4) + 1) as 1 | 2 | 3 | 4;
  } else {
    actor.comboStep = 1;
  }
  actor.lastM1At = room.matchTime;

  const fx = Math.sin(actor.rotY);
  const fz = Math.cos(actor.rotY);
  const isFourthStep = actor.comboStep === 4;
  const isDownslam = isFourthStep && !actor.grounded;
  const isMiniUppercut = isFourthStep && actor.grounded && jumpHeld;

  const stepSpec = TSB_M1_STEPS[actor.comboStep - 1];
  actor.actionState = isDownslam ? 'downslam' : isMiniUppercut ? 'uppercut_launch' : 'attack';
  actor.abilitySlot = 0;
  actor.actionDuration = stepSpec.totalSec;
  actor.actionTimer = stepSpec.totalSec;
  actor.m1Variant = isFourthStep ? 'heavy' : 'light';
  actor.tsbM1SlowdownActive = true;
  actor.pendingM1BufferTimer = 0;

  // Controlled forward micro-step instead of slippery burst lunge
  const stepped = resolveObstacleCollisions(
    room.mapId,
    actor.x + fx * TSB_M1_MICRO_STEP,
    actor.y,
    actor.z + fz * TSB_M1_MICRO_STEP,
    0.55,
    room.obstacles
  );
  actor.x = stepped.x;
  actor.z = stepped.z;
  actor.vx = fx * 2.2;
  actor.vz = fz * 2.2;

  actor.pendingM1Swing = {
    step: actor.comboStep,
    windupRemaining: stepSpec.windupSec,
    activeRemaining: stepSpec.activeSec,
    isDownslam,
    isMiniUppercut,
    hitIds: new Set<string>(),
    hitAny: false,
    debugEmitted: false,
  };

  const pal = resolveSkinVfxPalette(actor.fighterId, actor.skinId);
  helpers.pushEvent(room, {
    kind: 'cast',
    attackerId: actor.playerId,
    fighterId: actor.fighterId,
    skinId: actor.skinId,
    x: actor.x,
    y: actor.y + 1.1,
    z: actor.z,
    dirX: fx,
    dirZ: fz,
    colorHex: pal.primaryHex,
    abilitySlot: 0,
    comboStep: actor.comboStep,
    m1Variant: actor.m1Variant,
  });
}

function resolveTsbM1ObbCheck(
  room: TsbRoomState,
  actor: TsbActor,
  swing: TsbPendingM1Swing,
  emitDebugNow: boolean,
  helpers: TsbHostHelpers
): void {
  const stepSpec = TSB_M1_STEPS[swing.step - 1];
  const attackerGroundY =
    getObstacleSupportY(room.mapId, actor.x, actor.y + 0.5, actor.z, 0.45, room.obstacles) +
    getMapTerrainHeight(room.mapId, actor.x, actor.z);

  for (const target of room.actors) {
    if (target.playerId === actor.playerId || target.isKO) continue;
    if (swing.hitIds.has(target.playerId)) continue;

    const inObb = isTargetInsideForwardObb({
      attackerX: actor.x,
      attackerGroundY,
      attackerZ: actor.z,
      attackerRotY: actor.rotY,
      targetX: target.x,
      targetY: target.y,
      targetZ: target.z,
      minFwd: TSB_M1_OBB.minFwd,
      maxFwd: TSB_M1_OBB.maxFwd,
      halfW: TSB_M1_OBB.halfW,
      minH: TSB_M1_OBB.minH,
      maxH: TSB_M1_OBB.maxH,
      targetRadius: 0.42,
    });
    if (!inObb) continue;

    swing.hitIds.add(target.playerId);

    if (swing.isDownslam) {
      const res = resolveAttackAgainstTarget(
        room,
        actor,
        target,
        {
          baseDamage: TSB_DOWNSLAM.damage,
          hitstunSec: 0.42,
          rollSec: TSB_DOWNSLAM.rollSec,
          knockback: TSB_DOWNSLAM.knockback,
          launchYVel: TSB_DOWNSLAM.slamYVel,
          unblockable: false,
          hitsGrounded: true,
          isM1OrDash: true,
          isEmpoweredEligible: true,
          tagLabel: 'DOWNSLAM! (NO EVASIVE)',
        },
        helpers
      );
      if (res === 'hit' || res === 'blocked' || res === 'perfect_block') swing.hitAny = true;
    } else if (swing.isMiniUppercut) {
      const res = resolveAttackAgainstTarget(
        room,
        actor,
        target,
        {
          baseDamage: TSB_MINI_UPPERCUT.damage,
          hitstunSec: TSB_MINI_UPPERCUT.airHitstunSec,
          knockback: TSB_MINI_UPPERCUT.knockback,
          launchYVel: TSB_MINI_UPPERCUT.launchYVel,
          unblockable: false,
          hitsGrounded: false,
          isM1OrDash: true,
          isEmpoweredEligible: true,
          tagLabel: 'MINI-UPPERCUT!',
        },
        helpers
      );
      if (res === 'hit' || res === 'blocked' || res === 'perfect_block') swing.hitAny = true;
    } else {
      const res = resolveAttackAgainstTarget(
        room,
        actor,
        target,
        {
          baseDamage: stepSpec.damage,
          hitstunSec: stepSpec.hitstunSec,
          ragdollSec: stepSpec.ragdollSec > 0 ? stepSpec.ragdollSec : undefined,
          knockback: stepSpec.knockback,
          unblockable: false,
          hitsGrounded: false,
          isM1OrDash: true,
          isEmpoweredEligible: true,
          checkWallAfter: stepSpec.step === 4,
        },
        helpers
      );
      if (res === 'hit' || res === 'blocked' || res === 'perfect_block') swing.hitAny = true;
    }
  }

  if (swing.hitAny && (actor.tsbHitStopTimer ?? 0) <= 0) {
    actor.tsbHitStopTimer = TSB_M1_HIT_STOP_SEC;
  }

  if (!swing.debugEmitted && (swing.hitAny || emitDebugNow)) {
    swing.debugEmitted = true;
    helpers.pushEvent(room, {
      kind: swing.hitAny ? 'hit' : 'cast',
      attackerId: actor.playerId,
      fighterId: actor.fighterId,
      skinId: actor.skinId,
      x: actor.x,
      y: attackerGroundY,
      z: actor.z,
      dirX: Math.sin(actor.rotY),
      dirZ: Math.cos(actor.rotY),
      colorHex: swing.hitAny ? 0x22c55e : 0xef4444,
      abilitySlot: 0,
      comboStep: swing.step,
      tsbHitboxDebug: {
        x: Number(actor.x.toFixed(2)),
        y: Number(attackerGroundY.toFixed(2)),
        z: Number(actor.z.toFixed(2)),
        rotY: Number(actor.rotY.toFixed(3)),
        minFwd: TSB_M1_OBB.minFwd,
        maxFwd: TSB_M1_OBB.maxFwd,
        halfW: TSB_M1_OBB.halfW,
        minH: TSB_M1_OBB.minH,
        maxH: TSB_M1_OBB.maxH,
        hit: swing.hitAny,
      },
    });
  }
}

export function setTsbActorFrontDashStyle(actor: TsbActor, style: TsbFrontDashStyle): void {
  actor.tsbFrontDashStyle = style === 'pure_cartwheel' ? 'pure_cartwheel' : 'cartwheel_punch';
}

export function tryTsbJumpCancelFrontDash(
  _room: TsbRoomState,
  _actor: TsbActor,
  _helpers: TsbHostHelpers
): boolean {
  // Cartwheel is strictly reserved for Backward Dash (S+Q); Front Dash uses 0.50s Superman dash.
  return false;
}

export function handleTsbAbility(
  room: TsbRoomState,
  actor: TsbActor,
  slot: AbilitySlot,
  opts: { jumpHeld?: boolean; shiftLock?: boolean; aimYaw?: number },
  helpers: TsbHostHelpers
): void {
  if (typeof opts.aimYaw === 'number' && Number.isFinite(opts.aimYaw)) {
    actor.aimYaw = opts.aimYaw;
  }
  if (opts.jumpHeld !== undefined) actor.jumpHeld = opts.jumpHeld;
  if (opts.shiftLock !== undefined) actor.shiftLock = opts.shiftLock;

  if (isActorBusyInAction(actor)) return;

  // M1 (slot 0)
  if (slot === 0) {
    if ((actor.skillLockTimer ?? 0) > 0) return;

    // 0.12s M1 Pre-Buffer when already swinging so next hit queues cleanly after follow-through
    if (
      actor.pendingM1Swing ||
      (actor.actionTimer > 0.04 &&
        actor.actionState !== 'idle' &&
        actor.actionState !== 'move' &&
        actor.actionState !== 'jump')
    ) {
      actor.pendingM1BufferTimer = TSB_M1_PRE_BUFFER_SEC;
      actor.pendingM1JumpHeld = Boolean(actor.jumpHeld);
      return;
    }

    startTsbM1Swing(room, actor, Boolean(actor.jumpHeld), helpers);
    return;
  }

  // Skills 1, 2, 3, 4 map from AbilitySlot 2, 3, 4, 7 (also accept 6 for slot 4 just in case)
  const skillIndex: 1 | 2 | 3 | 4 | null =
    slot === 2 ? 1 : slot === 3 ? 2 : slot === 4 ? 3 : slot === 7 || slot === 6 ? 4 : null;
  if (!skillIndex) return;

  const cds = actor.tsbCooldowns ?? [0, 0, 0, 0];
  actor.tsbCooldowns = cds;
  if (cds[skillIndex - 1] > 0.05) return;

  // Cancel rule: Skill 1..4 can cancel Side Dash OR M1 steps 1..3!
  const canCancel =
    actor.actionState === 'idle' ||
    actor.actionState === 'move' ||
    actor.actionState === 'jump' ||
    actor.actionState === 'dash' ||
    ((actor.actionState === 'attack' || Boolean(actor.pendingM1Swing)) && actor.comboStep <= 3);
  if (!canCancel) return;

  actor.pendingM1Swing = null;
  actor.pendingM1BufferTimer = 0;
  actor.tsbM1SlowdownActive = false;
  actor.tsbDashSubType = null;
  clearActorBlockState(actor);
  if (actor.shiftLock) {
    actor.rotY = actor.aimYaw;
  }
  const fx = Math.sin(actor.rotY);
  const fz = Math.cos(actor.rotY);
  const spec = getTsbSkillSpec(actor.fighterId, skillIndex);
  const pal = resolveSkinVfxPalette(actor.fighterId, actor.skinId);

  cds[skillIndex - 1] = spec.cooldown;
  actor.abilitySlot = slot;

  // Counters (ONLY JM skill 4 and Khen skill 4)
  if (spec.isCounter) {
    actor.actionState = 'counter_stance';
    actor.actionDuration = spec.counterWindowSec ?? 0.52;
    actor.actionTimer = actor.actionDuration;
    actor.tsbCounterWindowTimer = actor.actionDuration;
    actor.vx = 0;
    actor.vz = 0;
    helpers.pushEvent(room, {
      kind: 'cast',
      attackerId: actor.playerId,
      fighterId: actor.fighterId,
      skinId: actor.skinId,
      x: actor.x,
      y: actor.y + 1.15,
      z: actor.z,
      dirX: fx,
      dirZ: fz,
      colorHex: pal.primaryHex,
      abilitySlot: slot,
      tsbSkillSlot: skillIndex,
      callout: `${spec.name.toUpperCase()} STANCE!`,
    });
    return;
  }

  actor.actionState = 'skill';
  actor.actionDuration = spec.duration;
  actor.actionTimer = spec.duration;
  actor.skillLockTimer = Math.max(0.24, spec.windup + 0.14);

  if (spec.kind === 'melee_extender' || spec.kind === 'blink_slash' || spec.kind === 'launcher') {
    actor.vx = fx * 17.5;
    actor.vz = fz * 17.5;
  }

  helpers.pushEvent(room, {
    kind: 'cast',
    attackerId: actor.playerId,
    fighterId: actor.fighterId,
    skinId: actor.skinId,
    x: actor.x,
    y: actor.y + 1.15,
    z: actor.z,
    dirX: fx,
    dirZ: fz,
    colorHex: pal.primaryHex,
    abilitySlot: slot,
    tsbSkillSlot: skillIndex,
    callout: spec.name.toUpperCase(),
  });

  const executeSkillImpact = () => {
    if (actor.isKO || (actor.tsbHitstunTimer ?? 0) > 0 || (actor.tsbRagdollTimer ?? 0) > 0) return;

    const cFx = Math.sin(actor.rotY);
    const cFz = Math.cos(actor.rotY);

    // Projectile / Beam / Volley skills
    if (spec.kind === 'projectile_volley' || spec.kind === 'beam_shot') {
      const count = spec.kind === 'beam_shot' ? 1 : 3;
      const spreadAngles = count === 1 ? [0] : [-0.14, 0, 0.14];
      const dmgPerProj = Number((spec.damage / count).toFixed(1));
      for (const ang of spreadAngles) {
        const yaw = actor.rotY + ang;
        const pvx = Math.sin(yaw) * (spec.kind === 'beam_shot' ? 42 : 30);
        const pvz = Math.cos(yaw) * (spec.kind === 'beam_shot' ? 42 : 30);
        room.projectiles.push({
          id: helpers.makeId('tsbproj'),
          ownerId: actor.playerId,
          fighterId: actor.fighterId,
          skinId: actor.skinId,
          kind:
            spec.kind === 'beam_shot'
              ? 'solarRailgun'
              : actor.fighterId === 'damen'
              ? 'bullet'
              : 'crescent',
          x: actor.x + Math.sin(yaw) * 1.0,
          y: actor.y + 1.15,
          z: actor.z + Math.cos(yaw) * 1.0,
          vx: pvx,
          vz: pvz,
          rotY: yaw,
          colorHex: pal.primaryHex,
          age: 0,
          maxAge: spec.range / (spec.kind === 'beam_shot' ? 42 : 30),
          maxRange: spec.range,
          damage: dmgPerProj,
          knockback: spec.knockback,
          hitstunSec: spec.hitstunSec,
          unblockable: spec.unblockable,
          hitsGrounded: spec.hitsGrounded,
          hitIds: new Set<string>(),
        });
      }
      if (spec.kind === 'beam_shot') {
        helpers.pushEvent(room, {
          kind: 'beam',
          attackerId: actor.playerId,
          fighterId: actor.fighterId,
          skinId: actor.skinId,
          x: actor.x + cFx * spec.range,
          y: actor.y + 1.15,
          z: actor.z + cFz * spec.range,
          originX: actor.x,
          originY: actor.y + 1.15,
          originZ: actor.z,
          dirX: cFx,
          dirZ: cFz,
          colorHex: pal.primaryHex,
          tsbSkillSlot: skillIndex,
        });
      }
      return;
    }

    // Melee / AoE / Pull / Blink / Heavy Launch skills
    let landedTarget: TsbActor | null = null;
    for (const target of room.actors) {
      if (target.playerId === actor.playerId || target.isKO) continue;
      if (Math.abs(target.y - actor.y) > 3.5) continue;
      const dx = target.x - actor.x;
      const dz = target.z - actor.z;
      const dist = Math.hypot(dx, dz);
      if (dist > spec.range) continue;
      const isAoe = spec.kind === 'aoe_slam' || (spec.kind === 'heavy_launch' && actor.fighterId === 'damen');
      if (!isAoe && dist > 0.25 && (dx / dist) * cFx + (dz / dist) * cFz < 0.05) continue;

      let customKb = spec.knockback;
      const launchY: number | undefined = spec.kind === 'launcher' ? 11.4 : undefined;

      if (spec.kind === 'blink_slash') {
        const behindX = target.x - (dx / Math.max(0.1, dist)) * 1.4;
        const behindZ = target.z - (dz / Math.max(0.1, dist)) * 1.4;
        const safe = resolveObstacleCollisions(room.mapId, behindX, actor.y, behindZ, 0.45, room.obstacles);
        actor.x = safe.x;
        actor.z = safe.z;
        actor.rotY = Math.atan2(target.x - actor.x, target.z - actor.z);
      } else if (spec.kind === 'pull') {
        const pullX = actor.x + cFx * 2.1;
        const pullZ = actor.z + cFz * 2.1;
        const safeT = resolveObstacleCollisions(room.mapId, pullX, target.y, pullZ, 0.45, room.obstacles);
        target.x = safeT.x;
        target.z = safeT.z;
        customKb = 0.5;
      }

      const res = resolveAttackAgainstTarget(
        room,
        actor,
        target,
        {
          baseDamage: spec.damage,
          hitstunSec: spec.hitstunSec,
          ragdollSec: spec.ragdollSec,
          knockback: customKb,
          launchYVel: launchY,
          unblockable: spec.unblockable,
          hitsGrounded: spec.hitsGrounded,
          isM1OrDash: false,
          isEmpoweredEligible: false,
          checkWallAfter: spec.kind === 'heavy_launch',
        },
        helpers
      );
      if (res === 'hit') {
        landedTarget = target;
        if (!isAoe) break;
      }
    }

    if (spec.kind === 'aoe_slam' || spec.kind === 'heavy_launch') {
      helpers.pushEvent(room, {
        kind: 'shockwave',
        attackerId: actor.playerId,
        targetId: landedTarget?.playerId,
        fighterId: actor.fighterId,
        skinId: actor.skinId,
        x: actor.x + cFx * 1.2,
        y: actor.y + 0.4,
        z: actor.z + cFz * 1.2,
        radius: spec.range,
        colorHex: pal.primaryHex,
        tsbSkillSlot: skillIndex,
      });
    }
  };

  if (spec.windup <= 0.04) {
    executeSkillImpact();
  } else {
    room.tsbDelayedHits.push({ remaining: spec.windup, run: executeSkillImpact });
  }
}

export function handleTsbDash(
  room: TsbRoomState,
  actor: TsbActor,
  rawMoveX: number | undefined,
  rawMoveZ: number | undefined,
  rawAimYaw: number | undefined,
  explicitDashDir: 'front' | 'back' | 'left' | 'right' | 'evasive' | 'cartwheel_evade' | undefined,
  helpers: TsbHostHelpers,
  frontDashStyleOverride?: TsbFrontDashStyle
): void {
  if (actor.isKO) return;
  if (typeof rawAimYaw === 'number' && Number.isFinite(rawAimYaw)) {
    actor.aimYaw = rawAimYaw;
  }
  if (frontDashStyleOverride) {
    actor.tsbFrontDashStyle = frontDashStyleOverride;
  }

  // 1) Check Wall Combo activation first (W + Q within 0.25s of 4th M1 / Front Dash hitting a wall)
  const moveDir: TsbDashDirection =
    explicitDashDir && explicitDashDir !== 'evasive' && explicitDashDir !== 'cartwheel_evade'
      ? explicitDashDir
      : resolveTsbDashDirection(rawMoveX ?? actor.moveX, rawMoveZ ?? actor.moveZ);

  if (
    (actor.tsbWallComboWindowTimer ?? 0) > 0 &&
    actor.tsbWallComboTargetId &&
    (actor.tsbWallComboCooldown ?? 0) <= 0 &&
    moveDir === 'front'
  ) {
    const target = room.actors.find((a) => a.playerId === actor.tsbWallComboTargetId && !a.isKO);
    actor.tsbWallComboWindowTimer = 0;
    actor.tsbWallComboTargetId = null;
    if (target) {
      actor.pendingM1Swing = null;
      actor.tsbM1SlowdownActive = false;
      actor.tsbWallComboCooldown = TSB_WALL_COMBO.cooldownSec;
      const dx = target.x - actor.x;
      const dz = target.z - actor.z;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      const dirX = dx / d;
      const dirZ = dz / d;
      actor.x = target.x - dirX * 1.45;
      actor.z = target.z - dirZ * 1.45;
      actor.rotY = Math.atan2(dirX, dirZ);
      actor.actionState = 'wall_slam';
      actor.actionDuration = 0.42;
      actor.actionTimer = 0.42;
      actor.iframeTimer = Math.max(actor.iframeTimer, 0.42);

      target.actionState = 'wall_slam';
      target.tsbRagdollTimer = 1.65;
      target.actionTimer = 1.65;
      target.actionDuration = 1.65;
      target.vx = dirX * 9.5;
      target.vz = dirZ * 9.5;
      target.yVel = 4.2;

      const wallCheck = findNearestWallForCombo(
        target.x,
        Math.max(0, target.y),
        target.z,
        room.obstacles,
        ARENA_RADIUS,
        3.2
      );
      if (wallCheck.obstacle?.destructible) {
        helpers.damageObstacle(
          room,
          wallCheck.obstacle,
          TSB_WALL_COMBO.obstacleDamage,
          target.x,
          target.y + 1.2,
          target.z,
          resolveSkinVfxPalette(actor.fighterId, actor.skinId).primaryHex
        );
      }

      helpers.pushEvent(room, {
        kind: 'shockwave',
        attackerId: actor.playerId,
        targetId: target.playerId,
        fighterId: actor.fighterId,
        skinId: actor.skinId,
        x: target.x,
        y: target.y + 1.2,
        z: target.z,
        radius: 3.4,
        colorHex: 0x38bdf8,
        damage: TSB_WALL_COMBO.bonusDamage,
        isCrit: true,
        hitStopMs: 115,
        callout: `WALL COMBO! +${TSB_WALL_COMBO.bonusDamage}% DMG`,
      });
      applyTsbDamage(room, actor, target, TSB_WALL_COMBO.bonusDamage, helpers, true);
      return;
    }
  }

  // 2) Check Ragdoll Cancel / Evasive (Q while ragdolled, blocked during un-rollable 0.70s Roll!)
  const isRagdolled = (actor.tsbRagdollTimer ?? 0) > 0;
  if (isRagdolled) {
    if ((actor.tsbRollTimer ?? 0) > 0) return;
    if ((actor.tsbEvasiveCooldown ?? 0) > 0.05) return;

    actor.tsbRagdollTimer = 0;
    actor.tsbHitstunTimer = 0;
    actor.pendingM1Swing = null;
    actor.tsbM1SlowdownActive = false;
    actor.tsbEvasiveCooldown = TSB_DASH_CONFIG.evasiveCooldownSec;
    actor.tsbEvasiveMaxCooldown = TSB_DASH_CONFIG.evasiveCooldownSec;
    actor.iframeTimer = Math.max(actor.iframeTimer, TSB_DASH_CONFIG.evasiveIframeSec);
    actor.actionState = 'dash';
    actor.dashDir = 'evasive';
    actor.tsbDashSubType = 'evasive';
    actor.tsbDashStage = 1;
    actor.actionDuration = TSB_DASH_CONFIG.evasiveDurationSec;
    actor.actionTimer = TSB_DASH_CONFIG.evasiveDurationSec;

    const dashYaw = actor.shiftLock ? actor.aimYaw : actor.rotY;
    const mx = rawMoveX ?? actor.moveX;
    const mz = rawMoveZ ?? actor.moveZ;
    let dx = Math.hypot(mx, mz) > 0.15 ? mx : -Math.sin(dashYaw);
    let dz = Math.hypot(mx, mz) > 0.15 ? mz : -Math.cos(dashYaw);
    const mag = Math.max(0.01, Math.hypot(dx, dz));
    dx /= mag;
    dz /= mag;
    actor.dashMoveX = dx;
    actor.dashMoveZ = dz;
    actor.dashSpeed = TSB_DASH_CONFIG.evasiveSpeed;
    actor.vx = dx * TSB_DASH_CONFIG.evasiveSpeed;
    actor.vz = dz * TSB_DASH_CONFIG.evasiveSpeed;
    actor.yVel = 6.2;
    actor.grounded = false;

    helpers.pushEvent(room, {
      kind: 'evade',
      attackerId: actor.playerId,
      fighterId: actor.fighterId,
      skinId: actor.skinId,
      x: actor.x,
      y: actor.y + 1.0,
      z: actor.z,
      dirX: dx,
      dirZ: dz,
      colorHex: 0x22d3ee,
      dashSubType: 'evasive',
      callout: 'EVASIVE!',
    });
    return;
  }

  if (isActorBusyInAction(actor)) return;

  actor.pendingM1Swing = null;
  actor.pendingM1BufferTimer = 0;
  actor.tsbM1SlowdownActive = false;
  clearActorBlockState(actor);

  const basis = computeTsbCameraBasis(actor.aimYaw);
  if (actor.shiftLock) {
    actor.rotY = actor.aimYaw;
  }

  const pal = resolveSkinVfxPalette(actor.fighterId, actor.skinId);

  // 3) Side Dash (A+Q / D+Q) — 2.0s independent CD, strict right-hand camRight math (-camRight / +camRight), HP% speed scaling
  if (moveDir === 'left' || moveDir === 'right') {
    if ((actor.tsbSideDashCooldown ?? 0) > 0.05) return;
    actor.tsbSideDashCooldown = TSB_DASH_CONFIG.sideCooldownSec;
    actor.actionState = 'dash';
    actor.dashDir = moveDir;
    actor.tsbDashSubType = moveDir === 'left' ? 'side_left' : 'side_right';
    actor.tsbDashStage = 1;
    actor.actionDuration = TSB_DASH_CONFIG.sideDurationSec;
    actor.actionTimer = TSB_DASH_CONFIG.sideDurationSec;

    // Counter-dash check: if enemy near us is mid-side-dash, snap cleanly behind their recovery!
    const sideEnemy = room.actors.find(
      (a) =>
        a.playerId !== actor.playerId &&
        !a.isKO &&
        !a.isDummy &&
        a.actionState === 'dash' &&
        (a.dashDir === 'left' || a.dashDir === 'right') &&
        Math.hypot(a.x - actor.x, a.z - actor.z) <= 6.2
    );
    if (sideEnemy) {
      const counterPos = computeSideDashCounterPosition(sideEnemy.x, sideEnemy.z, sideEnemy.rotY, ARENA_RADIUS);
      actor.x = counterPos.x;
      actor.z = counterPos.z;
      actor.rotY = counterPos.rotY;
      actor.vx = 0;
      actor.vz = 0;
      helpers.pushEvent(room, {
        kind: 'dash',
        attackerId: actor.playerId,
        fighterId: actor.fighterId,
        skinId: actor.skinId,
        x: actor.x,
        y: actor.y + 1.0,
        z: actor.z,
        colorHex: 0x38bdf8,
        dashSubType: actor.tsbDashSubType,
        callout: 'COUNTER-DASH!',
      });
      return;
    }

    const sideSpeed = computeTsbSideDashSpeed(actor.hp, TSB_MAX_HP);
    const sideSign = moveDir === 'left' ? -1 : 1;
    const dirX = basis.rightX * sideSign;
    const dirZ = basis.rightZ * sideSign;
    actor.vx = dirX * sideSpeed;
    actor.vz = dirZ * sideSpeed;
    actor.dashMoveX = dirX;
    actor.dashMoveZ = dirZ;
    actor.dashSpeed = sideSpeed;

    helpers.pushEvent(room, {
      kind: 'dash',
      attackerId: actor.playerId,
      fighterId: actor.fighterId,
      skinId: actor.skinId,
      x: actor.x,
      y: actor.y + 0.9,
      z: actor.z,
      dirX,
      dirZ,
      colorHex: pal.primaryHex,
      dashSubType: actor.tsbDashSubType,
    });
    return;
  }

  // 4) Front / Back Dash — shared 5.0s CD, aligned to camera basis (+camForward / -camForward)
  if ((actor.tsbFrontBackDashCooldown ?? 0) > 0.05) return;
  actor.tsbFrontBackDashCooldown = TSB_DASH_CONFIG.frontBackCooldownSec;
  actor.actionState = 'dash';
  actor.dashDir = moveDir;
  actor.rotY = actor.aimYaw;

  const fx = basis.fwdX;
  const fz = basis.fwdZ;

  if (moveDir === 'back') {
    // Cartwheel is strictly for Backward Dash (S+Q), constant smooth velocity start to end
    actor.tsbDashSubType = 'back_cartwheel';
    actor.tsbDashStage = 1;
    actor.tsbBackRollStage2Triggered = false;
    actor.actionDuration = TSB_DASH_CONFIG.backDurationSec;
    actor.actionTimer = TSB_DASH_CONFIG.backDurationSec;
    actor.dashMoveX = -fx;
    actor.dashMoveZ = -fz;
    actor.dashSpeed = TSB_DASH_CONFIG.backSpeedStage1;
    actor.vx = -fx * TSB_DASH_CONFIG.backSpeedStage1;
    actor.vz = -fz * TSB_DASH_CONFIG.backSpeedStage1;
    helpers.pushEvent(room, {
      kind: 'dash',
      attackerId: actor.playerId,
      fighterId: actor.fighterId,
      skinId: actor.skinId,
      x: actor.x,
      y: actor.y + 0.9,
      z: actor.z,
      dirX: -fx,
      dirZ: -fz,
      colorHex: pal.primaryHex,
      dashSubType: 'back_cartwheel',
      comboStep: 1,
    });
    return;
  }

  // Front Dash (W+Q / neutral Q): 0.50s constant-speed Superman Pose dash; hits enemy in front at the END of the 0.50s dodge!
  actor.tsbDashSubType = 'front_superman';
  actor.tsbDashStage = 1;
  actor.actionDuration = TSB_DASH_CONFIG.frontDurationSec;
  actor.actionTimer = TSB_DASH_CONFIG.frontDurationSec;
  actor.dashMoveX = fx;
  actor.dashMoveZ = fz;
  actor.dashSpeed = TSB_DASH_CONFIG.frontSpeed;
  actor.vx = fx * TSB_DASH_CONFIG.frontSpeed;
  actor.vz = fz * TSB_DASH_CONFIG.frontSpeed;
  actor.landedCurrentAction = false;

  helpers.pushEvent(room, {
    kind: 'dash',
    attackerId: actor.playerId,
    fighterId: actor.fighterId,
    skinId: actor.skinId,
    x: actor.x,
    y: actor.y + 0.9,
    z: actor.z,
    dirX: fx,
    dirZ: fz,
    colorHex: pal.primaryHex,
    dashSubType: 'front_superman',
    comboStep: 1,
  });
}

export function handleTsbThrowDebris(
  room: TsbRoomState,
  actor: TsbActor,
  aimYaw: number | undefined,
  helpers: TsbHostHelpers
): void {
  if (isActorBusyInAction(actor)) return;
  if (typeof aimYaw === 'number' && Number.isFinite(aimYaw)) {
    actor.aimYaw = aimYaw;
  }

  // If already carrying debris, throw it!
  if (actor.tsbCarryingDebris) {
    actor.tsbCarryingDebris = false;
    const yaw = actor.shiftLock ? actor.aimYaw : actor.rotY;
    actor.rotY = yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    room.projectiles.push({
      id: helpers.makeId('debrisproj'),
      ownerId: actor.playerId,
      fighterId: actor.fighterId,
      skinId: actor.skinId,
      kind: 'magmaBoulder',
      x: actor.x + fx * 1.0,
      y: actor.y + 1.3,
      z: actor.z + fz * 1.0,
      vx: fx * TSB_DEBRIS_CONFIG.throwSpeed,
      vz: fz * TSB_DEBRIS_CONFIG.throwSpeed,
      rotY: yaw,
      colorHex: 0x94a3b8,
      age: 0,
      maxAge: TSB_DEBRIS_CONFIG.throwRange / TSB_DEBRIS_CONFIG.throwSpeed,
      maxRange: TSB_DEBRIS_CONFIG.throwRange,
      damage: TSB_DEBRIS_CONFIG.throwDamage,
      knockback: 8.2,
      hitstunSec: TSB_DEBRIS_CONFIG.throwHitstunSec,
      unblockable: false,
      hitsGrounded: false,
      hitIds: new Set<string>(),
      isDebris: true,
    });
    helpers.pushEvent(room, {
      kind: 'cast',
      attackerId: actor.playerId,
      fighterId: actor.fighterId,
      x: actor.x,
      y: actor.y + 1.3,
      z: actor.z,
      dirX: fx,
      dirZ: fz,
      colorHex: 0x94a3b8,
      callout: 'DEBRIS THROW!',
    });
    return;
  }

  // Otherwise try picking up nearest active loose concrete debris
  for (const prop of room.tsbDebris) {
    if (!prop.active) continue;
    if (Math.hypot(prop.x - actor.x, prop.z - actor.z) <= TSB_DEBRIS_CONFIG.pickupRadius) {
      prop.active = false;
      prop.carrierId = actor.playerId;
      prop.respawnTimer = TSB_DEBRIS_CONFIG.respawnSec;
      actor.tsbCarryingDebris = true;
      helpers.pushEvent(room, {
        kind: 'pickup',
        attackerId: actor.playerId,
        x: prop.x,
        y: prop.y,
        z: prop.z,
        colorHex: 0x94a3b8,
        callout: 'PICKED UP CONCRETE DEBRIS ([E] THROW)',
      });
      return;
    }
  }
}

function tickTsbBot(room: TsbRoomState, bot: TsbActor, dt: number, helpers: TsbHostHelpers): void {
  if (bot.isKO || isActorBusyInAction(bot)) {
    // AI Evasive when ragdolled!
    if ((bot.tsbRagdollTimer ?? 0) > 0.3 && (bot.tsbRollTimer ?? 0) <= 0 && (bot.tsbEvasiveCooldown ?? 0) <= 0) {
      if (Math.random() < dt * 2.4) {
        handleTsbDash(room, bot, Math.random() - 0.5, Math.random() - 0.5, bot.rotY, 'evasive', helpers);
      }
    }
    return;
  }

  bot.botScanTimer = (bot.botScanTimer ?? 0) - dt;
  if (bot.botScanTimer <= 0) {
    bot.botScanTimer = 0.25;
    let best: TsbActor | null = null;
    let bestDist = 42;
    for (const candidate of room.actors) {
      if (candidate.playerId === bot.playerId || candidate.isKO || candidate.isDummy) continue;
      const d = Math.hypot(candidate.x - bot.x, candidate.z - bot.z);
      if (d < bestDist) {
        bestDist = d;
        best = candidate;
      }
    }
    bot.botTargetId = best?.playerId ?? null;
    if (!bot.botStrafeDir || Math.random() < 0.35) {
      bot.botStrafeDir = Math.random() < 0.5 ? -1 : 1;
    }
  }

  const target = room.actors.find((a) => a.playerId === bot.botTargetId && !a.isKO);
  if (!target) {
    bot.moveX = 0;
    bot.moveZ = 0;
    bot.blockHeld = false;
    return;
  }

  const dx = target.x - bot.x;
  const dz = target.z - bot.z;
  const dist = Math.max(0.01, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;
  bot.aimYaw = Math.atan2(dirX, dirZ);

  // If enemy swings nearby, occasionally block!
  const enemyAttackingNear =
    dist < 4.5 && (target.actionState === 'attack' || target.actionState === 'skill');
  if (enemyAttackingNear && Math.random() < 0.45) {
    bot.blockHeld = true;
    bot.moveX = 0;
    bot.moveZ = 0;
    bot.rotY = bot.aimYaw;
    return;
  }
  bot.blockHeld = false;

  if (dist > 3.2) {
    bot.moveX = dirX;
    bot.moveZ = dirZ;
    if (dist > 6.5 && dist < 13.0 && (bot.tsbFrontBackDashCooldown ?? 0) <= 0 && Math.random() < dt * 1.4) {
      bot.rotY = bot.aimYaw;
      handleTsbDash(room, bot, 0, -1, bot.aimYaw, 'front', helpers);
      return;
    }
    if (dist < 7.0 && (bot.tsbSideDashCooldown ?? 0) <= 0 && Math.random() < dt * 0.9) {
      bot.rotY = bot.aimYaw;
      handleTsbDash(room, bot, bot.botStrafeDir ?? 1, 0, bot.aimYaw, (bot.botStrafeDir ?? 1) < 0 ? 'left' : 'right', helpers);
      return;
    }
  } else {
    bot.moveX = dirX * 0.3;
    bot.moveZ = dirZ * 0.3;
    bot.rotY = bot.aimYaw;

    // Pick skill or M1
    const cds = bot.tsbCooldowns ?? [0, 0, 0, 0];
    const readySlots: Array<AbilitySlot> = [];
    if (cds[0] <= 0) readySlots.push(2);
    if (cds[1] <= 0) readySlots.push(3);
    if (cds[2] <= 0) readySlots.push(4);
    if (cds[3] <= 0 && (bot.fighterId === 'prime' || bot.fighterId === 'marjohn' || bot.fighterId === 'damen')) {
      readySlots.push(7);
    }

    if (readySlots.length > 0 && Math.random() < dt * 2.2) {
      const chosen = readySlots[Math.floor(Math.random() * readySlots.length)];
      handleTsbAbility(room, bot, chosen, { aimYaw: bot.aimYaw, shiftLock: true }, helpers);
      return;
    }

    if (bot.actionTimer <= 0.02 && Math.random() < dt * 5.2) {
      handleTsbAbility(
        room,
        bot,
        0,
        { aimYaw: bot.aimYaw, shiftLock: true, jumpHeld: bot.comboStep === 3 && Math.random() < 0.35 },
        helpers
      );
    }
  }
}

export function tickTsbRoom(room: TsbRoomState, dt: number, helpers: TsbHostHelpers): void {
  room.matchTime += dt;

  // Delayed skill windups
  for (let i = room.tsbDelayedHits.length - 1; i >= 0; i--) {
    const item = room.tsbDelayedHits[i];
    item.remaining -= dt;
    if (item.remaining <= 0) {
      room.tsbDelayedHits.splice(i, 1);
      item.run();
    }
  }

  // Debris respawns & auto-pickup on walkover if hands free
  for (const prop of room.tsbDebris) {
    if (!prop.active) {
      prop.respawnTimer -= dt;
      if (prop.respawnTimer <= 0) {
        prop.active = true;
        prop.carrierId = null;
        prop.x = prop.homeX;
        prop.y = prop.homeY;
        prop.z = prop.homeZ;
      }
    }
  }

  for (const actor of room.actors) {
    // Respawn countdown for KO'd players / AI
    if (actor.isKO) {
      actor.tsbRespawnTimer = Math.max(0, (actor.tsbRespawnTimer ?? 0) - dt);
      if (actor.tsbRespawnTimer <= 0) {
        const sp = pickSafeTsbSpawn(room);
        actor.isKO = false;
        actor.koTime = null;
        actor.hp = TSB_MAX_HP;
        actor.maxHp = TSB_MAX_HP;
        actor.damagePhase = 'NORMAL';
        actor.x = sp.x;
        actor.z = sp.z;
        actor.y = getObstacleSupportY(room.mapId, sp.x, 0.5, sp.z, 0.45, room.obstacles);
        actor.vx = 0;
        actor.vz = 0;
        actor.yVel = 0;
        actor.grounded = true;
        actor.rotY = sp.rotY;
        actor.actionState = 'idle';
        actor.actionTimer = 0;
        actor.tsbHitstunTimer = 0;
        actor.tsbRagdollTimer = 0;
        actor.tsbRollTimer = 0;
        actor.tsbGuardBreakTimer = 0;
        actor.tsbCooldowns = [0, 0, 0, 0];
        actor.tsbFrontBackDashCooldown = 0;
        actor.tsbSideDashCooldown = 0;
        actor.tsbEvasiveCooldown = 0;
        actor.tsbDashSubType = null;
        actor.tsbM1SlowdownActive = false;
        actor.pendingM1Swing = null;
        actor.pendingM1BufferTimer = 0;
        actor.tsbHitStopTimer = 0;
        actor.iframeTimer = 1.0;
      }
      continue;
    }

    // Cooldowns & Status Timers
    if (actor.iframeTimer > 0) actor.iframeTimer = Math.max(0, actor.iframeTimer - dt);
    if ((actor.skillLockTimer ?? 0) > 0) actor.skillLockTimer = Math.max(0, (actor.skillLockTimer ?? 0) - dt);
    if ((actor.tsbFrontBackDashCooldown ?? 0) > 0) actor.tsbFrontBackDashCooldown = Math.max(0, (actor.tsbFrontBackDashCooldown ?? 0) - dt);
    if ((actor.tsbSideDashCooldown ?? 0) > 0) actor.tsbSideDashCooldown = Math.max(0, (actor.tsbSideDashCooldown ?? 0) - dt);
    if ((actor.tsbEvasiveCooldown ?? 0) > 0) actor.tsbEvasiveCooldown = Math.max(0, (actor.tsbEvasiveCooldown ?? 0) - dt);
    if ((actor.tsbWallComboCooldown ?? 0) > 0) actor.tsbWallComboCooldown = Math.max(0, (actor.tsbWallComboCooldown ?? 0) - dt);
    if ((actor.tsbWallComboWindowTimer ?? 0) > 0) {
      actor.tsbWallComboWindowTimer = Math.max(0, (actor.tsbWallComboWindowTimer ?? 0) - dt);
      if (actor.tsbWallComboWindowTimer <= 0) actor.tsbWallComboTargetId = null;
    }
    if ((actor.tsbWhiffBlockLockoutTimer ?? 0) > 0) {
      actor.tsbWhiffBlockLockoutTimer = Math.max(0, (actor.tsbWhiffBlockLockoutTimer ?? 0) - dt);
    }
    if ((actor.tsbBlackFlashWindowTimer ?? 0) > 0) {
      actor.tsbBlackFlashWindowTimer = Math.max(0, (actor.tsbBlackFlashWindowTimer ?? 0) - dt);
    }
    if ((actor.postGetupGraceTimer ?? 0) > 0) {
      actor.postGetupGraceTimer = Math.max(0, (actor.postGetupGraceTimer ?? 0) - dt);
    }
    if ((actor.dashRecoilTimer ?? 0) > 0) {
      actor.dashRecoilTimer = Math.max(0, (actor.dashRecoilTimer ?? 0) - dt);
    }
    if ((actor.tsbGuardBreakTimer ?? 0) > 0) {
      actor.tsbGuardBreakTimer = Math.max(0, (actor.tsbGuardBreakTimer ?? 0) - dt);
    }
    if ((actor.pendingM1BufferTimer ?? 0) > 0) {
      actor.pendingM1BufferTimer = Math.max(0, (actor.pendingM1BufferTimer ?? 0) - dt);
    }
    if ((actor.tsbHitStopTimer ?? 0) > 0) {
      actor.tsbHitStopTimer = Math.max(0, (actor.tsbHitStopTimer ?? 0) - dt);
    }

    const cds = actor.tsbCooldowns ?? [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      if (cds[i] > 0) cds[i] = Math.max(0, cds[i] - dt);
    }
    actor.tsbCooldowns = cds;
    actor.cooldowns = [0, 0, cds[0], cds[1], cds[2], 0, 0, cds[3]];
    actor.dashCooldown = actor.tsbFrontBackDashCooldown ?? 0;
    actor.dashMaxCooldown = TSB_DASH_CONFIG.frontBackCooldownSec;

    // Training Dummy timers & behaviors
    if (actor.isDummy) {
      if ((actor.tsbDummyResetTimer ?? 0) > 0) {
        actor.tsbDummyResetTimer = Math.max(0, (actor.tsbDummyResetTimer ?? 0) - dt);
        if (actor.tsbDummyResetTimer <= 0) {
          actor.hp = TSB_MAX_HP;
          actor.damagePhase = 'NORMAL';
          actor.tsbDummyComboHits = 0;
          actor.tsbDummyComboDmg = 0;
        }
      }
      if (room.tsbDummyMode === 'auto_evasive' && (actor.tsbRagdollTimer ?? 0) > 0.25 && (actor.tsbRollTimer ?? 0) <= 0) {
        if ((actor.tsbEvasiveCooldown ?? 0) <= 0) {
          handleTsbDash(room, actor, 1, 0, actor.rotY, 'evasive', helpers);
        }
      }
      actor.blockHeld = room.tsbDummyMode === 'auto_block' && (actor.tsbGuardBreakTimer ?? 0) <= 0;
    }

    // Ragdoll / Roll / Hitstun progression + 0.5s natural getup grace
    if ((actor.tsbRagdollTimer ?? 0) > 0) {
      const wasRoll = (actor.tsbRollTimer ?? 0) > 0;
      actor.tsbRagdollTimer = Math.max(0, (actor.tsbRagdollTimer ?? 0) - dt);
      if (wasRoll) {
        actor.tsbRollTimer = Math.max(0, (actor.tsbRollTimer ?? 0) - dt);
      }
      if (actor.tsbRagdollTimer <= 0) {
        actor.tsbRollTimer = 0;
        actor.postGetupGraceTimer = TSB_DASH_CONFIG.postGetupGraceSec;
        if (actor.actionState === 'ragdoll' || actor.actionState === 'roll' || actor.actionState === 'wall_slam') {
          actor.actionState = actor.grounded ? 'idle' : 'jump';
          actor.actionTimer = 0;
        }
      }
    } else if ((actor.tsbHitstunTimer ?? 0) > 0) {
      actor.tsbHitstunTimer = Math.max(0, (actor.tsbHitstunTimer ?? 0) - dt);
      if (actor.tsbHitstunTimer <= 0 && (actor.actionState === 'stagger' || actor.actionState === 'uppercut_launch')) {
        actor.actionState = actor.grounded ? 'idle' : 'jump';
        actor.actionTimer = 0;
      }
    }

    // Cancel any pending M1 startup hitbox if attacker enters hitstun, ragdoll, or guard break
    if (
      actor.pendingM1Swing &&
      ((actor.tsbHitstunTimer ?? 0) > 0 ||
        (actor.tsbRagdollTimer ?? 0) > 0 ||
        (actor.tsbGuardBreakTimer ?? 0) > 0)
    ) {
      actor.pendingM1Swing = null;
      actor.pendingM1BufferTimer = 0;
      actor.tsbM1SlowdownActive = false;
    }

    // Weighted M1 Windup -> Active Forward OBB Hitbox -> Follow-through & 0.12s Pre-Buffer
    const effDt = (actor.tsbHitStopTimer ?? 0) > 0 ? dt * 0.22 : dt;
    if (actor.pendingM1Swing) {
      const swing = actor.pendingM1Swing;
      if (swing.windupRemaining > 0) {
        swing.windupRemaining -= effDt;
        if (swing.windupRemaining <= 0 && swing.activeRemaining > 0) {
          resolveTsbM1ObbCheck(room, actor, swing, false, helpers);
        }
      } else if (swing.activeRemaining > 0) {
        swing.activeRemaining -= effDt;
        const closingNow = swing.activeRemaining <= 0;
        resolveTsbM1ObbCheck(room, actor, swing, closingNow, helpers);
        if (closingNow && !swing.hitAny) {
          actor.tsbWhiffBlockLockoutTimer = TSB_WHIFF_BLOCK_LOCKOUT_SEC;
        }
      }
    }

    // Counter stance expiry -> whiff vulnerability!
    if ((actor.tsbCounterWindowTimer ?? 0) > 0) {
      actor.tsbCounterWindowTimer = Math.max(0, (actor.tsbCounterWindowTimer ?? 0) - dt);
      if (actor.tsbCounterWindowTimer <= 0 && actor.actionState === 'counter_stance') {
        const spec = getTsbSkillSpec(actor.fighterId, 4);
        const whiff = spec.whiffVulnSec ?? 0.45;
        actor.actionState = 'whiff';
        actor.whiffTimer = whiff;
        actor.actionTimer = whiff;
        actor.actionDuration = whiff;
      }
    }

    if (actor.actionTimer > 0) {
      actor.actionTimer = Math.max(0, actor.actionTimer - effDt);
      if (
        actor.actionTimer <= 0 &&
        actor.actionState !== 'dash' &&
        (actor.tsbHitstunTimer ?? 0) <= 0 &&
        (actor.tsbRagdollTimer ?? 0) <= 0
      ) {
        actor.pendingM1Swing = null;
        actor.tsbM1SlowdownActive = false;
        actor.tsbDashSubType = null;
        actor.tsbDashStage = 1;
        actor.actionState = actor.grounded ? 'idle' : 'jump';
        if ((actor.pendingM1BufferTimer ?? 0) > 0 && !isActorBusyInAction(actor)) {
          startTsbM1Swing(room, actor, Boolean(actor.pendingM1JumpHeld), helpers);
        }
      }
    } else if (actor.pendingM1Swing) {
      actor.pendingM1Swing = null;
      actor.tsbM1SlowdownActive = false;
    }

    // Keep M1 slowdown synced accurately
    actor.tsbM1SlowdownActive =
      Boolean(actor.pendingM1Swing) ||
      actor.actionState === 'attack' ||
      actor.actionState === 'uppercut_launch' ||
      actor.actionState === 'downslam';

    // 2-Stage Backward Cartwheel stage-2 transition (smooth constant speed)
    if (
      actor.actionState === 'dash' &&
      actor.dashDir === 'back' &&
      !actor.tsbBackRollStage2Triggered &&
      actor.actionTimer <= TSB_DASH_CONFIG.backDurationSec - TSB_DASH_CONFIG.backStageSplitSec
    ) {
      actor.tsbBackRollStage2Triggered = true;
      actor.tsbDashStage = 2;
      const basis = computeTsbCameraBasis(actor.aimYaw);
      actor.dashMoveX = -basis.fwdX;
      actor.dashMoveZ = -basis.fwdZ;
      actor.dashSpeed = TSB_DASH_CONFIG.backSpeedStage2;
      actor.vx = -basis.fwdX * TSB_DASH_CONFIG.backSpeedStage2;
      actor.vz = -basis.fwdZ * TSB_DASH_CONFIG.backSpeedStage2;
      const pal = resolveSkinVfxPalette(actor.fighterId, actor.skinId);
      helpers.pushEvent(room, {
        kind: 'dash',
        attackerId: actor.playerId,
        fighterId: actor.fighterId,
        skinId: actor.skinId,
        x: actor.x,
        y: actor.y + 0.7,
        z: actor.z,
        dirX: -basis.fwdX,
        dirZ: -basis.fwdZ,
        colorHex: pal.primaryHex,
        dashSubType: 'back_cartwheel',
        comboStep: 2,
      });
    }

    // Mid-Side Dash continuous curving following camera horizontal right basis (regardless of Shift-Lock!)
    if (actor.actionState === 'dash' && (actor.dashDir === 'left' || actor.dashDir === 'right') && !isActorBusyInAction(actor)) {
      const basis = computeTsbCameraBasis(actor.aimYaw);
      const sideSpeed = computeTsbSideDashSpeed(actor.hp, TSB_MAX_HP);
      const sideSign = actor.dashDir === 'left' ? -1 : 1;
      actor.vx = basis.rightX * sideSign * sideSpeed;
      actor.vz = basis.rightZ * sideSign * sideSpeed;
      actor.dashMoveX = basis.rightX * sideSign;
      actor.dashMoveZ = basis.rightZ * sideSign;
      actor.dashSpeed = sideSpeed;
    }

    // Shift-Lock continuous character lock
    if (actor.shiftLock && !actor.isDummy && !isActorBusyInAction(actor)) {
      actor.rotY = actor.aimYaw;
    }

    // Bot brain
    if (actor.isBot && !actor.isDummy) {
      tickTsbBot(room, actor, dt, helpers);
    }

    // Block hold detection (with whiff lockout enforcement)
    const canBlockNow =
      actor.blockHeld &&
      !isActorBusyInAction(actor) &&
      (actor.tsbWhiffBlockLockoutTimer ?? 0) <= 0 &&
      actor.actionState !== 'attack' &&
      actor.actionState !== 'uppercut_launch' &&
      actor.actionState !== 'downslam' &&
      actor.actionState !== 'skill' &&
      actor.actionState !== 'dash';
    if (canBlockNow) {
      if (!actor.prevBlockHeld) {
        actor.parryStartedAt = room.matchTime;
      }
      actor.shieldActive = true;
      actor.actionState = 'guard';
    } else {
      actor.shieldActive = false;
      if (actor.actionState === 'guard') {
        actor.actionState = actor.grounded ? 'idle' : 'jump';
      }
    }
    actor.prevBlockHeld = canBlockNow;

    // Grounded Roblox Horizontal Movement (zero ice-skating drift, 0.32x M1 slowdown)
    const freeMove =
      !actor.isDummy &&
      (actor.tsbHitstunTimer ?? 0) <= 0 &&
      (actor.tsbRagdollTimer ?? 0) <= 0 &&
      (actor.tsbGuardBreakTimer ?? 0) <= 0 &&
      (actor.dashRecoilTimer ?? 0) <= 0 &&
      (actor.tsbCounterWindowTimer ?? 0) <= 0 &&
      actor.actionState !== 'dash' &&
      actor.actionState !== 'wall_slam';

    if (freeMove) {
      const mag = Math.hypot(actor.moveX, actor.moveZ);
      let speedMult = actor.shieldActive ? TSB_BLOCK_WALK_SPEED_MULT : 1.0;
      if (actor.tsbM1SlowdownActive) {
        speedMult = Math.min(speedMult, TSB_M1_WALK_SLOW_MULT);
      }
      const moveSpeed = BASE_TSB_SPEED * speedMult;
      const hasInput = mag > 0.08;
      const nx = hasInput ? actor.moveX / Math.max(1, mag) : 0;
      const nz = hasInput ? actor.moveZ / Math.max(1, mag) : 0;
      const nextVel = stepTsbGroundedVelocity({
        vx: actor.vx,
        vz: actor.vz,
        inputDirX: nx,
        inputDirZ: nz,
        hasInput,
        grounded: actor.grounded,
        targetSpeed: moveSpeed,
        dt,
      });
      actor.vx = nextVel.vx;
      actor.vz = nextVel.vz;

      if (hasInput) {
        if (!actor.shiftLock && !actor.tsbM1SlowdownActive && actor.actionState !== 'skill') {
          actor.rotY = Math.atan2(nx, nz);
        }
        if (actor.grounded && (actor.actionState === 'idle' || actor.actionState === 'move')) {
          actor.actionState = 'move';
        }
      } else if (actor.grounded && actor.actionState === 'move') {
        actor.actionState = 'idle';
      }
    } else if (actor.actionState === 'dash' && (actor.dashRecoilTimer ?? 0) <= 0) {
      // Smooth, constant velocity from start to end of dash (no instant burst & brake decay)
      if (actor.dashMoveX !== undefined && actor.dashMoveZ !== undefined && actor.dashSpeed !== undefined) {
        actor.vx = actor.dashMoveX * actor.dashSpeed;
        actor.vz = actor.dashMoveZ * actor.dashSpeed;
      }
    } else {
      // Momentum decay strictly for knockback / hitstun / ragdoll / block recoil
      const damp = Math.pow(0.04, dt);
      actor.vx *= damp;
      actor.vz *= damp;
    }

    // Integrate XYZ + gravity + obstacle collisions
    actor.x += actor.vx * dt;
    actor.z += actor.vz * dt;

    // Prevent Front Superman Dash from clipping straight through a standing opponent directly in front
    if (actor.actionState === 'dash' && actor.tsbDashSubType === 'front_superman') {
      const fx = actor.dashMoveX ?? Math.sin(actor.rotY);
      const fz = actor.dashMoveZ ?? Math.cos(actor.rotY);
      for (const target of room.actors) {
        if (target.playerId === actor.playerId || target.isKO || (target.tsbRagdollTimer ?? 0) > 0) continue;
        if (Math.abs(target.y - actor.y) > 2.0) continue;
        const dx = target.x - actor.x;
        const dz = target.z - actor.z;
        const dist = Math.hypot(dx, dz);
        const forwardDot = dist > 0.001 ? (dx * fx + dz * fz) / dist : 1;
        if (dist < 1.35 && forwardDot > 0.35) {
          const safeDist = 1.35;
          const pushNx = dist > 0.001 ? dx / dist : fx;
          const pushNz = dist > 0.001 ? dz / dist : fz;
          actor.x = target.x - pushNx * safeDist;
          actor.z = target.z - pushNz * safeDist;
          break;
        }
      }
    }

    const r = Math.hypot(actor.x, actor.z);
    if (r > ARENA_RADIUS - 0.8) {
      const s = (ARENA_RADIUS - 0.8) / Math.max(0.01, r);
      actor.x *= s;
      actor.z *= s;
    }
    const safe = resolveObstacleCollisions(room.mapId, actor.x, actor.y, actor.z, 0.55, room.obstacles);
    actor.x = safe.x;
    actor.z = safe.z;

    // Resolve Dash Completion & Front Superman End-of-Dash Impact after full 0.50s travel
    if (actor.actionState === 'dash' && actor.actionTimer <= 0) {
      if (
        actor.dashDir === 'front' &&
        actor.tsbDashSubType === 'front_superman' &&
        !actor.landedCurrentAction
      ) {
        actor.landedCurrentAction = true;
        const fx = Math.sin(actor.rotY);
        const fz = Math.cos(actor.rotY);
        for (const target of room.actors) {
          if (target.playerId === actor.playerId || target.isKO) continue;
          const dx = target.x - actor.x;
          const dz = target.z - actor.z;
          const dist = Math.hypot(dx, dz);
          const dot = dist > 0.001 ? (dx * fx + dz * fz) / dist : 1;
          if (
            dist <= TSB_DASH_CONFIG.frontEndReach &&
            Math.abs(target.y - actor.y) < 2.3 &&
            (dot >= 0.05 || dist <= 1.75)
          ) {
            resolveAttackAgainstTarget(
              room,
              actor,
              target,
              {
                baseDamage: TSB_DASH_CONFIG.frontDamage,
                hitstunSec: 0.45,
                knockback: 11.5,
                unblockable: false,
                hitsGrounded: false,
                isM1OrDash: true,
                isEmpoweredEligible: false,
                bypassPostGetupGrace: true,
                checkWallAfter: true,
                tagLabel: 'SUPERMAN STRIKE!',
                onBlocked: () => {
                  actor.dashRecoilTimer = TSB_DASH_CONFIG.frontBlockedRecoilSec;
                  actor.actionState = 'whiff';
                  actor.actionTimer = TSB_DASH_CONFIG.frontBlockedRecoilSec;
                  actor.actionDuration = TSB_DASH_CONFIG.frontBlockedRecoilSec;
                  actor.tsbDashSubType = null;
                  actor.vx = -fx * 6.5;
                  actor.vz = -fz * 6.5;
                },
              },
              helpers
            );
            break;
          }
        }
      }

      if (actor.actionState === 'dash' && (actor.tsbHitstunTimer ?? 0) <= 0 && (actor.tsbRagdollTimer ?? 0) <= 0) {
        actor.pendingM1Swing = null;
        actor.tsbM1SlowdownActive = false;
        actor.tsbDashSubType = null;
        actor.tsbDashStage = 1;
        actor.dashMoveX = undefined;
        actor.dashMoveZ = undefined;
        actor.dashSpeed = undefined;
        if ((actor.dashRecoilTimer ?? 0) <= 0) {
          actor.vx = 0;
          actor.vz = 0;
        }
        actor.actionState = actor.grounded ? 'idle' : 'jump';
        if ((actor.pendingM1BufferTimer ?? 0) > 0 && !isActorBusyInAction(actor)) {
          startTsbM1Swing(room, actor, Boolean(actor.pendingM1JumpHeld), helpers);
        }
      }
    }

    actor.yVel -= GRAVITY * dt;
    actor.y += actor.yVel * dt;
    const supportY =
      getObstacleSupportY(room.mapId, actor.x, actor.y + 0.5, actor.z, 0.45, room.obstacles) +
      getMapTerrainHeight(room.mapId, actor.x, actor.z);
    if (actor.y <= supportY) {
      actor.y = supportY;
      actor.yVel = 0;
      actor.grounded = true;
      if (actor.actionState === 'jump') {
        actor.actionState = Math.hypot(actor.moveX, actor.moveZ) > 0.1 ? 'move' : 'idle';
      }
    } else {
      actor.grounded = false;
    }
  }

  // Projectiles & Debris ticks
  const nextProjectiles: TsbRoomState['projectiles'] = [];
  for (const p of room.projectiles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    if (p.age >= p.maxAge) continue;
    if (Math.hypot(p.x, p.z) > ARENA_RADIUS) continue;

    let hitSomething = false;
    for (const target of room.actors) {
      if (target.playerId === p.ownerId || target.isKO || p.hitIds.has(target.playerId)) continue;
      if (Math.hypot(target.x - p.x, target.z - p.z) <= 1.25 && Math.abs(target.y + 1.0 - p.y) <= 1.8) {
        p.hitIds.add(target.playerId);
        const owner = room.actors.find((a) => a.playerId === p.ownerId) ?? null;
        if (owner) {
          resolveAttackAgainstTarget(
            room,
            owner,
            target,
            {
              baseDamage: p.damage,
              hitstunSec: p.hitstunSec,
              knockback: p.knockback,
              unblockable: p.unblockable,
              hitsGrounded: p.hitsGrounded,
              isM1OrDash: false,
              isEmpoweredEligible: false,
            },
            helpers
          );
        }
        hitSomething = true;
        break;
      }
    }
    if (!hitSomething) nextProjectiles.push(p);
  }
  room.projectiles = nextProjectiles;
}
