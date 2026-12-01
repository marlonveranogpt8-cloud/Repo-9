import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TSB_ARENA_OBSTACLES,
  TSB_BLACK_FLASH_DAMAGE,
  TSB_CAMERA_CONFIG,
  TSB_CHARACTER_KITS,
  TSB_CRIT_M1_DAMAGE,
  TSB_DASH_CONFIG,
  TSB_DOWNSLAM,
  TSB_M1_STEPS,
  TSB_M1_WALK_SLOW_MULT,
  TSB_MAX_HP,
  TSB_MINI_UPPERCUT,
  TSB_WALL_COMBO,
  clampTsbCameraPitch,
  clampTsbCameraZoom,
  computeSideDashCounterPosition,
  computeTsbCameraBasis,
  computeTsbSideDashDistance,
  computeTsbTerrainCameraPullIn,
  findNearestWallForCombo,
  getTsbSkillSpec,
  isTargetInsideForwardObb,
  isWithinFrontalBlockCone,
  resolveEmpoweredM1Tier,
  resolveTsbBlockOutcome,
  resolveTsbDashDirection,
  resolveTsbDashDirectionFromCameraIntent,
  stepTsbGroundedVelocity,
} from './tsbLogic.ts';
import type { FighterId } from '../shared/gameData.ts';

test('TSB M1 chain totals 14% across 4 weighted hits with ~1.86s chain duration and 0.32x walk slowdown', () => {
  assert.equal(TSB_MAX_HP, 100);
  assert.equal(TSB_M1_WALK_SLOW_MULT, 0.32);
  assert.equal(TSB_M1_STEPS.length, 4);
  const totalDmg = TSB_M1_STEPS.reduce((sum, s) => sum + s.damage, 0);
  const totalSec = Number(TSB_M1_STEPS.reduce((sum, s) => sum + s.totalSec, 0).toFixed(2));
  assert.equal(totalDmg, 14);
  assert.equal(totalSec, 1.86);
  assert.equal(TSB_M1_STEPS[0].windupSec, 0.11);
  assert.equal(TSB_M1_STEPS[0].hitstunSec, 0.42);
  assert.equal(TSB_M1_STEPS[1].hitstunSec, 0.42);
  assert.equal(TSB_M1_STEPS[2].hitstunSec, 0.50);
  assert.equal(TSB_M1_STEPS[2].cancelWindow, true);
  assert.equal(TSB_M1_STEPS[3].windupSec, 0.14);
  assert.equal(TSB_M1_STEPS[3].ragdollSec, 2.0);
  assert.equal(TSB_MINI_UPPERCUT.airHitstunSec, 0.85);
  assert.equal(TSB_DOWNSLAM.rollSec, 0.70);
  assert.equal(TSB_WALL_COMBO.bonusDamage, 12);
  assert.equal(TSB_WALL_COMBO.cooldownSec, 6.0);
  assert.equal(TSB_WALL_COMBO.triggerWindowSec, 0.25);
});

test('Grounded Roblox movement accelerates within 0.04s, snaps on reversal, and stops dead with zero ice drift', () => {
  // Accelerate from rest to target speed (10) within 0.04s (~98%)
  let vel = { vx: 0, vz: 0 };
  vel = stepTsbGroundedVelocity({
    vx: vel.vx,
    vz: vel.vz,
    inputDirX: 1,
    inputDirZ: 0,
    hasInput: true,
    grounded: true,
    targetSpeed: 10,
    dt: 0.04,
  });
  assert.ok(vel.vx >= 9.6, `Expected >= 9.6 in 0.04s, got ${vel.vx}`);

  // Reversing A -> D immediately flips without sliding backward
  const reversed = stepTsbGroundedVelocity({
    vx: 10,
    vz: 0,
    inputDirX: -1,
    inputDirZ: 0,
    hasInput: true,
    grounded: true,
    targetSpeed: 10,
    dt: 1 / 60,
  });
  assert.ok(reversed.vx < 0, 'Reversal must immediately move into new negative X direction');

  // Releasing input stops dead cleanly within a couple frames
  let stopped = { vx: 10, vz: 0 };
  for (let i = 0; i < 6; i++) {
    stopped = stepTsbGroundedVelocity({
      vx: stopped.vx,
      vz: stopped.vz,
      inputDirX: 0,
      inputDirZ: 0,
      hasInput: false,
      grounded: true,
      targetSpeed: 10,
      dt: 1 / 60,
    });
  }
  assert.equal(stopped.vx, 0);
  assert.equal(stopped.vz, 0);
});

test('Camera horizontal basis vectors enforce strict right-hand screen-right (+camRight) math', () => {
  // Looking along -Z (yaw = PI), screen-right is +X
  const bPi = computeTsbCameraBasis(Math.PI);
  assert.ok(Math.abs(bPi.fwdZ + 1) < 1e-6);
  assert.ok(Math.abs(bPi.rightX - 1) < 1e-6);
  assert.ok(Math.abs(bPi.rightZ) < 1e-6);

  // Looking along +Z (yaw = 0), screen-right is -X
  const b0 = computeTsbCameraBasis(0);
  assert.ok(Math.abs(b0.fwdZ - 1) < 1e-6);
  assert.ok(Math.abs(b0.rightX + 1) < 1e-6);

  // Looking along +X (yaw = PI/2), screen-right is +Z
  const bHalf = computeTsbCameraBasis(Math.PI * 0.5);
  assert.ok(Math.abs(bHalf.fwdX - 1) < 1e-6);
  assert.ok(Math.abs(bHalf.rightZ - 1) < 1e-6);
});

test('Side Dash distance scales down proportionally with HP%', () => {
  const fullHpDist = computeTsbSideDashDistance(100, 100);
  const halfHpDist = computeTsbSideDashDistance(50, 100);
  const lowHpDist = computeTsbSideDashDistance(10, 100);
  assert.ok(fullHpDist > halfHpDist);
  assert.ok(halfHpDist > lowHpDist);
  assert.equal(TSB_DASH_CONFIG.frontBackCooldownSec, 5.0);
  assert.equal(TSB_DASH_CONFIG.sideCooldownSec, 2.0);
  assert.equal(TSB_DASH_CONFIG.evasiveCooldownSec, 18.0);
});

test('Directional dash detection maps W/S/A/D cleanly and prioritizes A/D lateral dashes over W/S diagonals', () => {
  assert.equal(resolveTsbDashDirection(0, -1), 'front');
  assert.equal(resolveTsbDashDirection(0, 0), 'front');
  assert.equal(resolveTsbDashDirection(0, 1), 'back');
  assert.equal(resolveTsbDashDirection(-1, 0), 'left');
  assert.equal(resolveTsbDashDirection(1, 0), 'right');
  // Diagonals W+A, W+D, S+A, S+D must ALWAYS resolve to left/right
  assert.equal(resolveTsbDashDirection(-0.707, -0.707), 'left');
  assert.equal(resolveTsbDashDirection(0.707, -0.707), 'right');
  assert.equal(resolveTsbDashDirectionFromCameraIntent(1, -1), 'left');
  assert.equal(resolveTsbDashDirectionFromCameraIntent(1, 1), 'right');
  assert.equal(resolveTsbDashDirectionFromCameraIntent(-1, 1), 'right');
  assert.equal(resolveTsbDashDirectionFromCameraIntent(-1, 0), 'back');
  assert.equal(resolveTsbDashDirectionFromCameraIntent(1, 0), 'front');
});

test('Forward OBB Hitbox strictly bounds forward (-0.4..4.2), lateral (±1.3), and height (0..3.4)', () => {
  // Target directly ahead within range
  assert.equal(
    isTargetInsideForwardObb({
      attackerX: 0,
      attackerGroundY: 0,
      attackerZ: 0,
      attackerRotY: 0,
      targetX: 0.9,
      targetY: 1.0,
      targetZ: 3.5,
    }),
    true
  );
  // Target outside forward range
  assert.equal(
    isTargetInsideForwardObb({
      attackerX: 0,
      attackerGroundY: 0,
      attackerZ: 0,
      attackerRotY: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 4.5,
    }),
    false
  );
  // Target outside lateral half-width
  assert.equal(
    isTargetInsideForwardObb({
      attackerX: 0,
      attackerGroundY: 0,
      attackerZ: 0,
      attackerRotY: 0,
      targetX: 1.6,
      targetY: 0,
      targetZ: 2.0,
    }),
    false
  );
  // Target behind attacker beyond -0.4
  assert.equal(
    isTargetInsideForwardObb({
      attackerX: 0,
      attackerGroundY: 0,
      attackerZ: 0,
      attackerRotY: 0,
      targetX: 0,
      targetY: 0,
      targetZ: -0.8,
    }),
    false
  );
});

test('Frontal 120° Block, Guard-Break, Perfect Block (0.18s) -> Crit (10%) -> Black Flash (24%)', () => {
  assert.equal(isWithinFrontalBlockCone(0, 0, 0, 0, 4), true);
  assert.equal(isWithinFrontalBlockCone(0, 0, 0, 1.5, 4), true);
  assert.equal(isWithinFrontalBlockCone(0, 0, 0, 0, -4), false);

  assert.equal(
    resolveTsbBlockOutcome({
      defenderBlocking: true,
      defenderX: 0,
      defenderZ: 0,
      defenderRotY: 0,
      attackerX: 0,
      attackerZ: 3,
      unblockable: false,
      isM1OrDash: true,
      blockStartedAtSec: 10.0,
      nowSec: 10.15,
    }),
    'perfect_block'
  );

  assert.equal(
    resolveTsbBlockOutcome({
      defenderBlocking: true,
      defenderX: 0,
      defenderZ: 0,
      defenderRotY: 0,
      attackerX: 0,
      attackerZ: 3,
      unblockable: false,
      isM1OrDash: true,
      blockStartedAtSec: 10.0,
      nowSec: 10.30,
    }),
    'blocked'
  );

  assert.equal(
    resolveTsbBlockOutcome({
      defenderBlocking: true,
      defenderX: 0,
      defenderZ: 0,
      defenderRotY: 0,
      attackerX: 0,
      attackerZ: -3,
      unblockable: false,
      isM1OrDash: true,
      blockStartedAtSec: 10.0,
      nowSec: 10.10,
    }),
    'guard_broken_backstab'
  );

  assert.equal(
    resolveTsbBlockOutcome({
      defenderBlocking: true,
      defenderX: 0,
      defenderZ: 0,
      defenderRotY: 0,
      attackerX: 0,
      attackerZ: 3,
      unblockable: true,
      isM1OrDash: false,
      blockStartedAtSec: 10.0,
      nowSec: 10.10,
    }),
    'guard_broken_skill'
  );

  const critHit = resolveEmpoweredM1Tier({
    baseDamage: 3,
    critReady: true,
    blackFlashReady: false,
    isM1OrUppercutOrDownslam: true,
  });
  assert.equal(critHit.tier, 'crit');
  assert.equal(critHit.damage, TSB_CRIT_M1_DAMAGE);
  assert.equal(critHit.consumedCrit, true);

  const bfHit = resolveEmpoweredM1Tier({
    baseDamage: 4,
    critReady: false,
    blackFlashReady: true,
    isM1OrUppercutOrDownslam: true,
  });
  assert.equal(bfHit.tier, 'black_flash');
  assert.equal(bfHit.damage, TSB_BLACK_FLASH_DAMAGE);
  assert.equal(bfHit.consumedBlackFlash, true);
});

test('Strictly ONLY JM and Khen have counters on Skill 4; Prime, Marjohn, Damen have NO counters', () => {
  const roster: FighterId[] = ['prime', 'jm', 'khen', 'marjohn', 'damen'];
  for (const id of roster) {
    const kit = TSB_CHARACTER_KITS[id];
    assert.equal(kit.length, 4, `${id} must have 4 base skills`);
    for (let s = 1; s <= 4; s++) {
      const skill = getTsbSkillSpec(id, s as 1 | 2 | 3 | 4);
      assert.equal(skill.slot, s);
      if ((id === 'jm' || id === 'khen') && s === 4) {
        assert.equal(skill.isCounter, true, `${id} slot 4 must be a counter`);
      } else {
        assert.equal(skill.isCounter, false, `${id} slot ${s} must NOT be a counter`);
      }
    }
  }
});

test('Camera pitch (-12..+65 deg), zoom clamps, terrain/wall pull-in, wall combo, and side-dash counter placement', () => {
  assert.equal(clampTsbCameraPitch(-1), TSB_CAMERA_CONFIG.minPitchRad);
  assert.equal(clampTsbCameraPitch(3), TSB_CAMERA_CONFIG.maxPitchRad);
  assert.equal(clampTsbCameraZoom(1), TSB_CAMERA_CONFIG.minZoom);
  assert.equal(clampTsbCameraZoom(50), TSB_CAMERA_CONFIG.maxZoom);

  // Looking sharply below ground triggers floor pull-in (< 1.0)
  const floorPull = computeTsbTerrainCameraPullIn(
    0,
    2.4,
    0,
    0,
    -1.2,
    10,
    TSB_ARENA_OBSTACLES,
    () => 0
  );
  assert.ok(floorPull < 1.0);

  const wallRes = findNearestWallForCombo(0, 0.2, -21.0, TSB_ARENA_OBSTACLES, 62.0);
  assert.equal(wallRes.hitWall, true);
  assert.ok(wallRes.obstacle);

  const counterPos = computeSideDashCounterPosition(5, 5, 0, 62.0);
  assert.ok(counterPos.z < 5);
});
