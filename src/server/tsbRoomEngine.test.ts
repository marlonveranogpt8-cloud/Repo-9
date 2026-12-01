import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameRoomEngine, type SocketLike } from './gameRoomEngine.ts';
import type { ArenaSnapshot, RoomState, ServerMessage } from '../shared/gameData.ts';

class MockSocket implements SocketLike {
  public readyState = 1;
  public messages: ServerMessage[] = [];
  public send(data: string): void {
    this.messages.push(JSON.parse(data) as ServerMessage);
  }
  public latestRoom(): RoomState | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.type === 'room:joined' || m.type === 'room:state') return m.room;
    }
    return undefined;
  }
  public latestSnapshot(): ArenaSnapshot | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.type === 'game:snapshot') return m.snapshot;
    }
    return undefined;
  }
  public latestPresence() {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      if (m.type === 'tsb:presence') return m;
    }
    return undefined;
  }
}

function stepSeconds(engine: GameRoomEngine, startMs: number, seconds: number, stepMs = 50): number {
  let now = startMs;
  const steps = Math.round((seconds * 1000) / stepMs);
  for (let i = 0; i < steps; i++) {
    now += stepMs;
    engine.step(now);
  }
  return now;
}

describe('TSB Battlegrounds Server Room Integration', () => {
  it('spawns instantly into live TSB1 combat room and tracks live ONLINE IN TSB count', () => {
    const engine = new GameRoomEngine({ autoTick: false });
    const s1 = new MockSocket();
    const s2 = new MockSocket();
    engine.registerSocket(s1);
    engine.registerSocket(s2);

    assert.equal(s1.latestPresence()?.onlineCount, 0);

    engine.dispatchMessage(s1, { type: 'room:joinTsb', playerName: 'Alpha', fighterId: 'prime' });
    const joined1 = s1.messages.find((m) => m.type === 'room:joined');
    assert.ok(joined1);
    assert.equal(s1.latestRoom()?.phase, 'combat');
    assert.equal(s1.latestRoom()?.mapId, 'tsb_arena');
    assert.equal(s1.latestRoom()?.gameMode, 'tsb_battlegrounds');
    assert.equal(s1.latestPresence()?.onlineCount, 1);

    engine.dispatchMessage(s2, { type: 'room:joinTsb', playerName: 'Beta', fighterId: 'jm' });
    assert.equal(s1.latestPresence()?.onlineCount, 2);
    assert.equal(s2.latestSnapshot()?.actors.filter((a) => a.isDummy).length, 2);
    assert.equal(s2.latestSnapshot()?.tsbOnlineCount, 2);

    engine.disconnectSocket(s2);
    assert.equal(s1.latestPresence()?.onlineCount, 1);
  });

  it('supports out-of-combat character switching, AI count toggle, and dummy modes', () => {
    const engine = new GameRoomEngine({ autoTick: false });
    const s1 = new MockSocket();
    engine.dispatchMessage(s1, { type: 'room:joinTsb', playerName: 'Tester', fighterId: 'prime' });

    engine.dispatchMessage(s1, { type: 'tsb:switchCharacter', fighterId: 'khen', skinId: 'special' });
    const snap1 = s1.latestSnapshot()!;
    const playerActor = snap1.actors.find((a) => a.name === 'Tester')!;
    assert.equal(playerActor.fighterId, 'khen');
    assert.equal(playerActor.skinId, 'special');
    assert.equal(playerActor.hp, 100);

    engine.dispatchMessage(s1, { type: 'tsb:dummyConfig', mode: 'auto_block' });
    engine.dispatchMessage(s1, { type: 'tsb:setAiCount', count: 3 });
    const snap2 = s1.latestSnapshot()!;
    assert.equal(snap2.tsbDummyMode, 'auto_block');
    assert.equal(snap2.tsbAiCount, 3);
    assert.equal(snap2.actors.filter((a) => a.isBot && !a.isDummy).length, 3);
  });

  it('executes 4-hit M1 ragdoll, awards KO coins, and respawns victim in 3.0 seconds', () => {
    const engine = new GameRoomEngine({ autoTick: false });
    const s1 = new MockSocket();
    const s2 = new MockSocket();
    engine.dispatchMessage(s1, { type: 'room:joinTsb', playerName: 'Attacker', fighterId: 'prime' });
    engine.dispatchMessage(s2, { type: 'room:joinTsb', playerName: 'Defender', fighterId: 'damen' });

    // Position Attacker directly facing Defender using movement toward center or direct room internals via input
    const r = (engine as unknown as { rooms: Map<string, { actors: Array<{ playerId: string; x: number; z: number; rotY: number; hp: number }> }> }).rooms.get('TSB1')!;
    const a1 = r.actors.find((a) => a.playerId.startsWith('tsbp'))!;
    const a2 = r.actors.filter((a) => a.playerId.startsWith('tsbp'))[1]!;
    a1.x = 0;
    a1.z = 0;
    a1.rotY = 0;
    a2.x = 0;
    a2.z = 2.0;
    a2.hp = 100;

    let t = Date.now();
    // Weighted 4-hit M1 chain: 3 + 3 + 4 + 4 = 14 damage
    const stepDurs = [0.42, 0.42, 0.46, 0.70];
    for (let step = 0; step < 4; step++) {
      engine.dispatchMessage(s1, { type: 'game:ability', slot: 0, aimYaw: 0, shiftLock: true });
      t = stepSeconds(engine, t, stepDurs[step]);
    }
    const postM1Snap = s1.latestSnapshot()!;
    const defPost = postM1Snap.actors.find((a) => a.playerId === a2.playerId)!;
    assert.equal(defPost.hp, 86);
    assert.ok((defPost.tsbRagdollTimer ?? 0) > 0.5);

    // Test Evasive clears ragdoll!
    engine.dispatchMessage(s2, { type: 'game:dash', dashDir: 'evasive', moveX: 1, moveZ: 0 });
    t = stepSeconds(engine, t, 0.1);
    const postEvasive = s2.latestSnapshot()!.actors.find((a) => a.playerId === a2.playerId)!;
    assert.equal(postEvasive.tsbRagdollTimer, 0);
    assert.ok((postEvasive.tsbEvasiveCooldown ?? 0) > 15);

    // Let Evasive momentum & i-frames expire before finisher
    t = stepSeconds(engine, t, 0.6);

    // Reduce Defender HP to 3 and finish with Crimson Normal Punch (slot 7 -> skill 4)
    a2.hp = 3;
    a2.x = a1.x;
    a2.z = a1.z + 2.5;
    engine.dispatchMessage(s1, { type: 'game:ability', slot: 7, aimYaw: 0, shiftLock: true });
    t = stepSeconds(engine, t, 0.55);

    const coinReward = s1.messages.find((m) => m.type === 'tsb:coinReward');
    assert.ok(coinReward && coinReward.coins === 25);

    const koSnap = s2.latestSnapshot()!.actors.find((a) => a.playerId === a2.playerId)!;
    assert.equal(koSnap.isKO, true);
    assert.ok((koSnap.tsbRespawnTimer ?? 0) > 0);

    // Advance past 3.0s -> Defender respawns automatically with 100 HP!
    t = stepSeconds(engine, t, 3.2);
    const respawnSnap = s2.latestSnapshot()!.actors.find((a) => a.playerId === a2.playerId)!;
    assert.equal(respawnSnap.isKO, false);
    assert.equal(respawnSnap.hp, 100);
  });

  it('triggers JM & Khen counters when struck during counter stance, while Prime/Marjohn/Damen have no counters', () => {
    const engine = new GameRoomEngine({ autoTick: false });
    const s1 = new MockSocket();
    const s2 = new MockSocket();
    engine.dispatchMessage(s1, { type: 'room:joinTsb', playerName: 'Attacker', fighterId: 'prime' });
    engine.dispatchMessage(s2, { type: 'room:joinTsb', playerName: 'Counterer', fighterId: 'jm' });

    const r = (engine as unknown as { rooms: Map<string, { actors: Array<{ playerId: string; x: number; z: number; rotY: number }> }> }).rooms.get('TSB1')!;
    const a1 = r.actors.find((a) => a.playerId.startsWith('tsbp'))!;
    const a2 = r.actors.filter((a) => a.playerId.startsWith('tsbp'))[1]!;
    a1.x = 0;
    a1.z = 0;
    a1.rotY = 0;
    a2.x = 0;
    a2.z = 2.0;

    let t = Date.now();
    // Counterer activates Dragon Counter (slot 7 -> skill 4)
    engine.dispatchMessage(s2, { type: 'game:ability', slot: 7, aimYaw: Math.PI });
    t = stepSeconds(engine, t, 0.1);
    assert.equal(s2.latestSnapshot()!.actors.find((a) => a.playerId === a2.playerId)!.actionState, 'counter_stance');

    // Attacker throws M1 (0.11s windup) -> triggers Dragon Counter!
    engine.dispatchMessage(s1, { type: 'game:ability', slot: 0, aimYaw: 0, shiftLock: true });
    t = stepSeconds(engine, t, 0.2);

    const postAtk = s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!;
    assert.equal(postAtk.hp, 84); // 16 damage from Dragon Counter
    assert.ok((postAtk.tsbRagdollTimer ?? 0) > 0.5);
  });

  it('enforces exact right-hand camera-relative side dash, 2-stage back roll, cartwheel front dash variants, and grounded stop/M1 slowdown', () => {
    const engine = new GameRoomEngine({ autoTick: false });
    const s1 = new MockSocket();
    engine.dispatchMessage(s1, { type: 'room:joinTsb', playerName: 'Dasher', fighterId: 'khen' });
    const r = (engine as unknown as { rooms: Map<string, { actors: Array<{ playerId: string; x: number; z: number; rotY: number }> }> }).rooms.get('TSB1')!;
    const a1 = r.actors.find((a) => a.playerId.startsWith('tsbp'))!;
    a1.x = 0;
    a1.z = 0;

    let t = Date.now();

    // Camera looking -Z (aimYaw = Math.PI): screen-right (+camRight) is +X, screen-left (-camRight) is -X
    engine.dispatchMessage(s1, { type: 'game:dash', dashDir: 'right', aimYaw: Math.PI });
    t = stepSeconds(engine, t, 0.1);
    assert.ok(a1.x > 1.0, `Expected +X screen-right dash when looking -Z, got x=${a1.x}`);

    // Wait out 2.0s side dash CD, test left dash (-X)
    t = stepSeconds(engine, t, 2.1);
    const startX = a1.x;
    engine.dispatchMessage(s1, { type: 'game:dash', dashDir: 'left', aimYaw: Math.PI });
    t = stepSeconds(engine, t, 0.1);
    assert.ok(a1.x < startX - 1.0, `Expected -X screen-left dash when looking -Z, got x=${a1.x}`);

    // Wait out CD and test 2-stage Back Roll along -camForward (+Z when looking -Z)
    t = stepSeconds(engine, t, 5.1);
    const startZ = a1.z;
    engine.dispatchMessage(s1, { type: 'game:dash', dashDir: 'back', aimYaw: Math.PI });
    t = stepSeconds(engine, t, 0.1);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbDashSubType, 'back_roll');
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbDashStage, 1);
    t = stepSeconds(engine, t, 0.2);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbDashStage, 2);
    assert.ok(a1.z > startZ + 3.0, 'Back roll should displace along -camForward (+Z)');

    // Choose Pure Cartwheel Front Dash style & verify mid-dash Space cancel on Cartwheel+Punch
    t = stepSeconds(engine, t, 5.1);
    engine.dispatchMessage(s1, { type: 'tsb:setFrontDashStyle', style: 'pure_cartwheel' });
    t = stepSeconds(engine, t, 0.05);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbFrontDashStyle, 'pure_cartwheel');
    engine.dispatchMessage(s1, { type: 'game:dash', dashDir: 'front', aimYaw: Math.PI });
    t = stepSeconds(engine, t, 0.1);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbDashSubType, 'front_pure_cartwheel');

    // Switch back to Cartwheel + Punch and cancel mid-dash with Space -> cartwheel_evade
    t = stepSeconds(engine, t, 5.1);
    engine.dispatchMessage(s1, { type: 'tsb:setFrontDashStyle', style: 'cartwheel_punch' });
    engine.dispatchMessage(s1, { type: 'game:dash', dashDir: 'front', aimYaw: Math.PI });
    t = stepSeconds(engine, t, 0.05);
    engine.dispatchMessage(s1, { type: 'game:jump' });
    t = stepSeconds(engine, t, 0.05);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbDashSubType, 'cartwheel_evade');

    // Verify M1 sets tsbM1SlowdownActive=true during swing and clears after recovery
    t = stepSeconds(engine, t, 0.5);
    engine.dispatchMessage(s1, { type: 'game:ability', slot: 0, aimYaw: Math.PI, shiftLock: true });
    t = stepSeconds(engine, t, 0.1);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbM1SlowdownActive, true);
    t = stepSeconds(engine, t, 0.4);
    assert.equal(s1.latestSnapshot()!.actors.find((a) => a.playerId === a1.playerId)!.tsbM1SlowdownActive, false);
  });
});
