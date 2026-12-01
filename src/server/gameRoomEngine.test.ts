import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRoomEngine, type SocketLike } from './gameRoomEngine.ts';
import type {
  ArenaSnapshot,
  ClientMessage,
  CombatEvent,
  FighterId,
  ServerMessage,
  SkinId,
} from '../shared/gameData.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';

function createTrainingHarness() {
  const engine = new GameRoomEngine({ autoTick: false });
  let now = Date.now() + 40;
  let playerId = '';
  let latestSnapshot: ArenaSnapshot | null = null;
  const events: CombatEvent[] = [];

  const socket: SocketLike = {
    readyState: 1,
    send() {},
    onServerMessage(msg: ServerMessage) {
      if (msg.type === 'room:joined') {
        playerId = msg.playerId;
      } else if (msg.type === 'game:snapshot') {
        latestSnapshot = msg.snapshot;
        if (msg.events.length > 0) events.push(...msg.events);
      }
    },
  };

  const send = (msg: ClientMessage) => engine.dispatchMessage(socket, msg);
  const stepSeconds = (sec: number, dtMs = 40) => {
    const steps = Math.ceil((sec * 1000) / dtMs);
    for (let i = 0; i < steps; i++) {
      now += dtMs;
      engine.step(now);
    }
  };

  send({
    type: 'room:create',
    playerName: 'EmoteTester',
    isSoloPractice: false,
    isTrainingMode: true,
  });
  send({ type: 'room:selectFighter', fighterId: 'prime' });
  send({ type: 'room:selectMap', mapId: 'shibuya' });
  send({ type: 'game:trainingConfig', dummyEnabled: true, zeroCooldowns: true });
  send({ type: 'room:setReady', ready: true });
  send({ type: 'room:startNow' });
  stepSeconds(5.3);

  const roomsMap = (engine as unknown as { rooms: Map<string, any> }).rooms;
  const room = Array.from(roomsMap.values())[0];

  return {
    engine,
    room,
    getPlayerId: () => playerId,
    getSnapshot: () => latestSnapshot,
    events,
    send,
    stepSeconds,
    cleanup: () => engine.dispose(),
  };
}

test('game:emote triggers emoteStart event & loops until instant zero-delay cancel by any combat action or damage', () => {
  const h = createTrainingHarness();
  try {
    const me = h.room.actors.find((a: any) => a.playerId === h.getPlayerId());
    assert.ok(me);

    // 1. Trigger an emote
    h.send({ type: 'game:emote', emoteId: 'take_the_l' });
    assert.equal(me.activeEmote, 'take_the_l');
    assert.equal(h.getSnapshot()?.actors.find((a) => a.playerId === me.playerId)?.activeEmote, 'take_the_l');
    assert.ok(h.events.some((ev) => ev.kind === 'emoteStart' && ev.emoteId === 'take_the_l'));

    // Emote loops smoothly across time until canceled
    h.stepSeconds(1.2);
    assert.equal(me.activeEmote, 'take_the_l');

    // 2. Movement immediately cancels emote with zero recovery delay
    h.send({ type: 'game:input', moveX: 0.9, moveZ: 0, aimYaw: 0 });
    assert.equal(me.activeEmote, null);
    h.send({ type: 'game:input', moveX: 0, moveZ: 0, aimYaw: 0 });

    // 3. Guard (blockHeld) immediately cancels emote
    h.send({ type: 'game:emote', emoteId: 'boss_hover' });
    assert.equal(me.activeEmote, 'boss_hover');
    h.send({ type: 'game:input', moveX: 0, moveZ: 0, aimYaw: 0, blockHeld: true });
    assert.equal(me.activeEmote, null);
    h.send({ type: 'game:input', moveX: 0, moveZ: 0, aimYaw: 0, blockHeld: false });

    // 4. Jump immediately cancels emote
    h.send({ type: 'game:emote', emoteId: 'sip_tea' });
    assert.equal(me.activeEmote, 'sip_tea');
    h.send({ type: 'game:jump' });
    assert.equal(me.activeEmote, null);
    h.stepSeconds(1.0);

    // 5. Dash immediately cancels emote
    h.send({ type: 'game:emote', emoteId: 'cossack_kick' });
    assert.equal(me.activeEmote, 'cossack_kick');
    h.send({ type: 'game:dash', moveX: 1, moveZ: 0, aimYaw: 0 });
    assert.equal(me.activeEmote, null);
    h.stepSeconds(0.5);

    // 6. Attack / Skill immediately cancels emote
    h.send({ type: 'game:emote', emoteId: 'double_bicep' });
    assert.equal(me.activeEmote, 'double_bicep');
    h.send({ type: 'game:ability', slot: 0, aimX: 0, aimZ: 1 });
    assert.equal(me.activeEmote, null);
    h.stepSeconds(0.5);

    // 7. Grab immediately cancels emote
    h.send({ type: 'game:emote', emoteId: 'throat_slash' });
    assert.equal(me.activeEmote, 'throat_slash');
    h.send({ type: 'game:grab', aimYaw: 0 });
    assert.equal(me.activeEmote, null);
    h.stepSeconds(0.5);

    // 8. Taking damage interrupts emote cleanly
    const dummy = h.room.actors.find((a: any) => a.isDummy);
    assert.ok(dummy);
    h.send({ type: 'game:emote', emoteId: 'slow_clap' });
    assert.equal(me.activeEmote, 'slow_clap');
    (h.engine as any).applyHit(h.room, dummy, me, 8, 12, 1.5, 1, 0, 0xffffff, false);
    assert.equal(me.activeEmote, null);
  } finally {
    h.cleanup();
  }
});

test('all 5 fighters propagate skinId and skin VFX colors across CombatEvents, entities, and Domains for Special and Ascended skins', () => {
  const fighters: FighterId[] = ['marjohn', 'prime', 'damen', 'khen', 'jm'];
  const skins: SkinId[] = ['special', 'ascended'];

  for (const fighterId of fighters) {
    for (const skinId of skins) {
      const h = createTrainingHarness();
      try {
        const pal = resolveSkinVfxPalette(fighterId, skinId);
        const me = h.room.actors.find((a: any) => a.playerId === h.getPlayerId());
        assert.ok(me);
        me.fighterId = fighterId;
        me.skinId = skinId;
        me.mana = 999;
        me.stamina = 999;
        me.domainGauge = 100;

        h.events.length = 0;

        // Cast M1, Skill 1, Skill 2, and Ultimate
        for (const slot of [0, 2, 3, 4] as const) {
          me.mana = 999;
          me.stamina = 999;
          h.send({ type: 'game:ability', slot, aimX: 4, aimZ: 0 });
          h.stepSeconds(0.5);
        }

        const castEvents = h.events.filter((ev) => ev.kind === 'cast' && ev.attackerId === me.playerId);
        assert.ok(
          castEvents.length >= 3,
          `${fighterId}/${skinId}: expected >= 3 cast events, got ${castEvents.length}`
        );
        for (const ev of castEvents) {
          assert.equal(ev.skinId, skinId, `${fighterId}/${skinId}: cast event missing skinId`);
          assert.equal(
            ev.colorHex,
            pal.primaryHex,
            `${fighterId}/${skinId}: cast event colorHex mismatch`
          );
        }

        // Check any spawned projectiles, zones, or telegraphs carry skinId
        const snap = h.getSnapshot();
        assert.ok(snap);
        for (const p of snap.projectiles) {
          if (p.ownerId === me.playerId) {
            assert.equal(p.skinId, skinId, `${fighterId}/${skinId}: projectile missing skinId`);
          }
        }
        for (const z of snap.zones) {
          if (z.ownerId === me.playerId) {
            assert.equal(z.skinId, skinId, `${fighterId}/${skinId}: zone missing skinId`);
          }
        }
        for (const t of snap.telegraphs) {
          if (t.ownerId === me.playerId) {
            assert.equal(t.skinId, skinId, `${fighterId}/${skinId}: telegraph missing skinId`);
          }
        }

        // For Ascended skin, test Slot 7 summon entities (turrets / clones / judgement spears)
        if (skinId === 'ascended') {
          me.mana = 999;
          me.stamina = 999;
          me.isKO = false;
          me.isStunned = false;
          me.silencedTimer = 0;
          me.actionState = 'idle';
          me.actionTimer = 0;
          me.channelKind = null;
          me.channelTimer = 0;
          h.send({ type: 'game:ability', slot: 7, aimX: 3, aimZ: 0 });
          h.stepSeconds(1.25);
          const s7 = h.getSnapshot()!;
          if (fighterId === 'marjohn' || fighterId === 'prime' || fighterId === 'damen') {
            const myTurrets = (s7.turrets ?? []).filter((tr) => tr.ownerId === me.playerId);
            assert.ok(myTurrets.length > 0, `${fighterId}/ascended: expected turret`);
            assert.equal(myTurrets[0].skinId, 'ascended');
          } else if (fighterId === 'khen') {
            const myClones = (s7.abyssalClones ?? []).filter((cl) => cl.ownerId === me.playerId);
            assert.ok(myClones.length > 0, 'khen/ascended: expected abyssal clone');
            assert.equal(myClones[0].skinId, 'ascended');
          } else if (fighterId === 'jm') {
            const mySpears = (s7.judgementSpears ?? []).filter((sp) => sp.ownerId === me.playerId);
            assert.ok(mySpears.length > 0, 'jm/ascended: expected judgement spear');
            assert.equal(mySpears[0].skinId, 'ascended');
          }
        }

        // Domain Expansion activation & color propagation
        me.domainGauge = 100;
        me.mana = 999;
        me.isKO = false;
        me.isStunned = false;
        me.silencedTimer = 0;
        me.actionState = 'idle';
        me.channelKind = null;
        h.send({ type: 'game:domainActivate' });
        h.stepSeconds(0.12);
        const castSnap = h.getSnapshot();
        assert.ok(castSnap?.castingDomain, `${fighterId}/${skinId}: expected castingDomain`);
        assert.equal(castSnap.castingDomain.skinId, skinId);
        assert.equal(castSnap.castingDomain.primaryHex, pal.primaryHex);

        h.stepSeconds(Math.max(0.5, (castSnap.castingDomain.duration ?? 4) + 0.25));
        const domSnap = h.getSnapshot();
        assert.ok(domSnap?.activeDomain, `${fighterId}/${skinId}: expected activeDomain`);
        assert.equal(domSnap.activeDomain.skinId, skinId);
        assert.equal(domSnap.activeDomain.primaryHex, pal.primaryHex);
        assert.equal(domSnap.activeDomain.secondaryHex, pal.secondaryHex);
      } finally {
        h.cleanup();
      }
    }
  }
});

test('gun_supply_havoc disables skills/domain/flight/orbs, starts with Knife M1, spawns chests/guns/throwables, and upgrades waves every 30s', () => {
  const engine = new GameRoomEngine({ autoTick: false });
  let now = Date.now() + 40;
  let playerId = '';
  let latestSnapshot: ArenaSnapshot | null = null;
  const events: CombatEvent[] = [];

  const socket: SocketLike = {
    readyState: 1,
    send() {},
    onServerMessage(msg: ServerMessage) {
      if (msg.type === 'room:joined') {
        playerId = msg.playerId;
      } else if (msg.type === 'game:snapshot') {
        latestSnapshot = msg.snapshot;
        if (msg.events.length > 0) events.push(...msg.events);
      }
    },
  };

  const send = (msg: ClientMessage) => engine.dispatchMessage(socket, msg);
  const stepSeconds = (sec: number, dtMs = 40) => {
    const steps = Math.ceil((sec * 1000) / dtMs);
    for (let i = 0; i < steps; i++) {
      now += dtMs;
      engine.step(now);
    }
  };

  try {
    send({
      type: 'room:create',
      playerName: 'GunTester',
      isSoloPractice: true,
      isTrainingMode: false,
      gameMode: 'gun_supply_havoc',
    });
    send({ type: 'room:selectFighter', fighterId: 'jm' });
    send({ type: 'room:selectSkin', skinId: 'ascended' });
    send({ type: 'room:selectMap', mapId: 'shibuya' });
    send({ type: 'room:setReady', ready: true });
    send({ type: 'room:startNow' });

    const roomsMap = (engine as unknown as { rooms: Map<string, any> }).rooms;
    const room = Array.from(roomsMap.values())[0];
    assert.ok(room);
    for (let i = 0; i < 200 && room.phase !== 'combat'; i++) {
      stepSeconds(0.04);
    }
    assert.equal(room.gameMode, 'gun_supply_havoc');
    assert.equal(room.phase, 'combat');

    const me = room.actors.find((a: any) => a.playerId === playerId);
    const bot = room.actors.find((a: any) => a.isBot);
    assert.ok(me && bot);

    // 1. Knife M1 start, 0 ammo, no flight, no domainGauge, no awakening orbs
    assert.equal(me.gunId, 'knife');
    assert.equal(me.gunAmmo, 0);
    assert.equal(me.domainGauge, 0);
    assert.equal(me.isFlying, false);
    assert.equal(bot.gunId, 'knife');
    const snap0 = latestSnapshot!;
    assert.equal(snap0.gameMode, 'gun_supply_havoc');
    assert.equal((snap0.awakeningOrbs ?? []).length, 0);
    assert.equal((snap0.supplyChests ?? []).length, 4);
    assert.ok((snap0.gunDrops ?? []).length >= 4);
    assert.ok((snap0.itemDrops ?? []).length >= 3);
    assert.equal(snap0.supplyWave, 0);

    // 2. Skills (2,3,4,5,6,7), Domain (V), and Flight (R) are blocked
    me.mana = 999;
    me.stamina = 999;
    me.domainGauge = 100;
    me.awakened = true;
    events.length = 0;
    for (const slot of [2, 3, 4, 5, 6, 7] as const) {
      send({ type: 'game:ability', slot, aimX: bot.x, aimZ: bot.z });
    }
    send({ type: 'game:domainActivate' });
    send({ type: 'game:toggleFlight' });
    stepSeconds(0.2);

    assert.equal(events.filter((e) => e.kind === 'cast').length, 0);
    assert.equal(room.castingDomain, null);
    assert.equal(room.activeDomain, null);
    assert.equal(me.isFlying, false);
    for (const slot of [2, 3, 4, 5, 6, 7] as const) {
      assert.equal(me.cooldowns[slot] ?? 0, 0);
    }

    // 3. Knife M1 close-range strike hits enemy cleanly
    bot.x = me.x;
    bot.z = me.z + 2.0;
    bot.hp = 100;
    bot.shieldActive = false;
    bot.parryWindow = false;
    send({ type: 'game:ability', slot: 0, aimX: bot.x, aimZ: bot.z });
    stepSeconds(0.25);
    assert.ok(bot.hp < 100, `expected knife M1 damage, bot hp=${bot.hp}`);
    assert.equal(latestSnapshot!.projectiles.length, 0);

    // 4. Walking onto a Supply Chest opens it and equips firearm + throwable
    const chest = room.supplyChests.find((c: any) => !c.opened);
    assert.ok(chest);
    me.x = chest.x;
    me.z = chest.z;
    stepSeconds(0.12);
    assert.equal(chest.opened, true);
    assert.equal(me.gunId, chest.rewardGunId);
    assert.ok(me.gunAmmo > 0);
    assert.ok(events.some((e) => e.kind === 'chestOpen'));

    // 5. Firing equipped firearm spawns gun projectiles & reverts to Knife at 0 ammo
    me.cooldowns[0] = 0;
    me.gunId = 'pistol';
    me.gunAmmo = 1;
    me.gunMaxAmmo = 12;
    bot.x = me.x + 22;
    bot.z = me.z;
    send({ type: 'game:ability', slot: 0, aimX: me.x + 12, aimZ: me.z });
    stepSeconds(0.16);
    assert.equal(me.gunId, 'knife');
    assert.equal(me.gunAmmo, 0);
    assert.ok(events.some((e) => e.kind === 'gunShot'));

    // 6. Throwables: smoke_bomb creates smokeCloud + stealth, flashbang blinds enemy, frag_bomb damages enemy
    me.heldItem = 'smoke_bomb';
    me.itemCooldown = 0;
    send({ type: 'game:useItem', aimX: me.x, aimZ: me.z });
    stepSeconds(0.1);
    assert.ok(room.zones.some((z: any) => z.kind === 'smokeCloud'));
    assert.equal(me.inSmokeCloud, true);

    me.heldItem = 'flashbang';
    me.itemCooldown = 0;
    bot.x = me.x + 6;
    bot.z = me.z;
    send({ type: 'game:useItem', aimX: bot.x, aimZ: bot.z });
    stepSeconds(0.1);
    assert.ok((bot.flashBlindTimer ?? 0) > 1.0);

    me.heldItem = 'frag_bomb';
    me.itemCooldown = 0;
    const hpBeforeFrag = bot.hp;
    send({ type: 'game:useItem', aimX: bot.x, aimZ: bot.z });
    stepSeconds(0.1);
    assert.ok(bot.hp < hpBeforeFrag);
    assert.ok(events.some((e) => e.kind === 'bombExplode'));

    // 7. Advancing to 30s and 60s spawns Wave 2 & Wave 3 (One-Shot Sniper & Minigun)
    bot.hp = 9999;
    bot.maxHp = 9999;
    me.hp = 9999;
    me.maxHp = 9999;
    stepSeconds(30.5);
    assert.ok(latestSnapshot!.supplyWave! >= 1, `expected wave >= 1, got ${latestSnapshot!.supplyWave}`);
    stepSeconds(30.5);
    assert.ok(latestSnapshot!.supplyWave! >= 2, `expected wave >= 2, got ${latestSnapshot!.supplyWave}`);
    const hasHeavyGun =
      room.gunDrops.some((g: any) => g.gunId === 'sniper' || g.gunId === 'minigun') ||
      room.supplyChests.some((c: any) => c.rewardGunId === 'sniper' || c.rewardGunId === 'minigun');
    assert.ok(hasHeavyGun, 'expected Wave 3 to include One-Shot Sniper or Vulcan Minigun');

    // 8. One-Shot Sniper deals 250 damage and pierces obstacles
    me.gunId = 'sniper';
    me.gunAmmo = 4;
    me.gunMaxAmmo = 4;
    me.cooldowns[0] = 0;
    me.actionState = 'idle';
    me.actionTimer = 0;
    bot.isKO = false;
    bot.hp = 100;
    bot.maxHp = 100;
    bot.shieldActive = false;
    bot.parryWindow = false;
    bot.iframeTimer = 0;
    bot.actionState = 'stagger';
    bot.actionTimer = 0.6;
    bot.vx = 0;
    bot.vz = 0;
    bot.x = me.x + 6;
    bot.y = me.y;
    bot.z = me.z;
    send({ type: 'game:ability', slot: 0, aimX: bot.x, aimZ: bot.z });
    stepSeconds(0.4);
    assert.ok(bot.isKO, `expected One-Shot Sniper to KO 100-HP target, hp=${bot.hp}`);
  } finally {
    engine.dispose();
  }
});

import { computePodiumStandings } from '../game/podiumScene.ts';

test('classic multi-round triggers roundEnd -> per-round mapVote preserving wins, and victory allows host mode & rounds switching', () => {
  const engine = new GameRoomEngine({ autoTick: false });
  let now = Date.now() + 40;
  let playerId = '';
  let latestRoom: any = null;

  const socket: SocketLike = {
    readyState: 1,
    send() {},
    onServerMessage(msg: ServerMessage) {
      if (msg.type === 'room:joined') {
        playerId = msg.playerId;
        latestRoom = msg.room;
      } else if (msg.type === 'room:state') {
        latestRoom = msg.room;
      }
    },
  };

  const send = (msg: ClientMessage) => engine.dispatchMessage(socket, msg);
  const stepSeconds = (sec: number, dtMs = 40) => {
    const steps = Math.ceil((sec * 1000) / dtMs);
    for (let i = 0; i < steps; i++) {
      now += dtMs;
      engine.step(now);
    }
  };

  try {
    send({
      type: 'room:create',
      playerName: 'RoundChamp',
      isSoloPractice: true,
      isTrainingMode: false,
      gameMode: 'classic',
    });
    assert.equal(latestRoom.winsToWin, 3);
    send({ type: 'room:setRounds', winsToWin: 2 });
    assert.equal(latestRoom.winsToWin, 2);
    send({ type: 'room:selectFighter', fighterId: 'jm' });
    send({ type: 'room:selectMap', mapId: 'shibuya' });
    send({ type: 'room:setReady', ready: true });
    send({ type: 'room:startNow' });
    stepSeconds(5.3);

    const roomsMap = (engine as unknown as { rooms: Map<string, any> }).rooms;
    const room = Array.from(roomsMap.values())[0];
    assert.equal(room.phase, 'combat');

    // KO bot to win Round 1 of FT2
    const bot = room.actors.find((a: any) => a.isBot);
    const me = room.actors.find((a: any) => a.playerId === playerId);
    assert.ok(bot && me);
    bot.hp = 1;
    bot.spawnProtectTimer = 0;
    bot.shieldActive = false;
    bot.parryWindow = false;
    bot.x = me.x + 2;
    bot.y = me.y;
    bot.z = me.z;
    send({ type: 'game:ability', slot: 0, aimX: bot.x, aimZ: bot.z });
    stepSeconds(1.8);

    assert.equal(room.phase, 'roundEnd');
    assert.equal(room.roundWinnerId, playerId);
    assert.equal(room.players.find((p: any) => p.playerId === playerId).wins, 1);

    // After roundEnd celebration, transitions to mapVote for Round 2!
    stepSeconds(3.2);
    assert.equal(room.phase, 'mapVote');
    assert.equal(room.mapVoteContext, 'nextRound');
    assert.equal(room.mapVotePool.length, 4);

    // Vote for a map and advance through mapVote + countdown -> wins must be preserved
    const nextMap = room.mapVotePool[1];
    send({ type: 'room:voteMap', mapId: nextMap });
    stepSeconds(5.2);
    assert.equal(room.phase, 'countdown');
    assert.equal(room.mapId, nextMap);
    assert.equal(room.players.find((p: any) => p.playerId === playerId).wins, 1);

    // Finish countdown and win Round 2 -> victory podium!
    stepSeconds(5.2);
    assert.equal(room.phase, 'combat');
    const bot2 = room.actors.find((a: any) => a.isBot);
    const me2 = room.actors.find((a: any) => a.playerId === playerId);
    assert.ok(bot2 && me2);
    bot2.hp = 1;
    bot2.spawnProtectTimer = 0;
    bot2.shieldActive = false;
    bot2.parryWindow = false;
    bot2.x = me2.x + 2;
    bot2.y = me2.y;
    bot2.z = me2.z;
    send({ type: 'game:ability', slot: 0, aimX: bot2.x, aimZ: bot2.z });
    stepSeconds(1.8);

    assert.equal(room.phase, 'victory');
    assert.equal(room.winnerId, playerId);

    // Host can switch Game Mode & Rounds directly on the Victory screen before Rematch
    send({ type: 'room:selectMode', gameMode: 'gun_supply_havoc' });
    assert.equal(room.gameMode, 'gun_supply_havoc');
    send({ type: 'room:setRounds', winsToWin: 3 });
    assert.equal(room.winsToWin, 3);
    send({ type: 'room:rematch' });
    assert.equal(room.phase, 'lobby');
    assert.equal(room.gameMode, 'gun_supply_havoc');
  } finally {
    engine.dispose();
  }
});

test('computePodiumStandings detects 2nd/3rd tie-brawl and last-place food target', () => {
  const mkActor = (playerId: string, wins: number, kills: number, damageDealt: number) =>
    ({
      playerId,
      fighterId: 'jm',
      wins,
      kills,
      damageDealt,
      isKO: false,
      isDummy: false,
      isNpcBoss: false,
    }) as any;

  const standings = computePodiumStandings(
    [
      mkActor('p1', 3, 4, 420),
      mkActor('p2', 1, 2, 210),
      mkActor('p3', 1, 2, 180),
      mkActor('p4', 0, 0, 55),
    ],
    'p1'
  );

  assert.equal(standings.get('p1')?.rank, 1);
  assert.equal(standings.get('p1')?.isTieBrawl, false);
  assert.equal(standings.get('p2')?.isTieBrawl, true);
  assert.equal(standings.get('p3')?.isTieBrawl, true);
  assert.equal(standings.get('p4')?.isLastPlace, true);
});


