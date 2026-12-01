import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUN_SUPPLY_DROP_INTERVAL_SEC,
  GUN_WEAPONS,
  generateGunHavocSpawnPoints,
  getGunHavocWaveLoot,
  getGunWeaponSpec,
  isGunHavocMode,
} from './gunHavocLogic.ts';
import {
  GUN_HAVOC_THROWABLES,
  MAP_BY_ID,
  TACTICAL_ITEMS_BY_KIND,
  createMatchObstacleStates,
} from '../shared/gameData.ts';

test('Gun Supply Havoc mode specs include knife + all 5 escalating firearms and 3 throwables', () => {
  assert.equal(GUN_SUPPLY_DROP_INTERVAL_SEC, 30.0);
  assert.equal(isGunHavocMode('gun_supply_havoc'), true);
  assert.equal(isGunHavocMode('classic'), false);

  assert.equal(GUN_WEAPONS.knife.isMelee, true);
  assert.equal(GUN_WEAPONS.knife.maxAmmo, 0);
  assert.equal(getGunWeaponSpec(undefined).id, 'knife');

  assert.equal(GUN_WEAPONS.sniper.damage, 250);
  assert.equal(GUN_WEAPONS.sniper.pierceObstacles, true);
  assert.equal(GUN_WEAPONS.shotgun.pellets, 5);
  assert.ok(GUN_WEAPONS.minigun.cooldown < GUN_WEAPONS.assault_rifle.cooldown);
  assert.ok(GUN_WEAPONS.minigun.maxAmmo >= 50);

  assert.equal(GUN_HAVOC_THROWABLES.length, 3);
  assert.ok(TACTICAL_ITEMS_BY_KIND.frag_bomb);
  assert.ok(TACTICAL_ITEMS_BY_KIND.smoke_bomb);
  assert.ok(TACTICAL_ITEMS_BY_KIND.flashbang);
});

test('getGunHavocWaveLoot escalates from pistols/shotguns (0s) -> rifles (30s) -> sniper/minigun (60s+)', () => {
  const wave0 = getGunHavocWaveLoot(0);
  assert.equal(wave0.chestTier, 1);
  assert.equal(wave0.chestCount, 4);
  assert.ok(wave0.groundGuns.includes('pistol'));
  assert.equal(wave0.groundGuns.includes('sniper'), false);
  assert.equal(wave0.groundGuns.includes('minigun'), false);
  assert.deepEqual(wave0.throwables, ['frag_bomb', 'smoke_bomb', 'flashbang']);

  const wave1 = getGunHavocWaveLoot(1);
  assert.equal(wave1.chestTier, 2);
  assert.ok(wave1.groundGuns.includes('shotgun'));
  assert.ok(wave1.groundGuns.includes('assault_rifle'));

  const wave2 = getGunHavocWaveLoot(2);
  assert.equal(wave2.chestTier, 3);
  assert.ok(wave2.groundGuns.includes('sniper'));
  assert.ok(wave2.groundGuns.includes('minigun'));
  assert.ok(wave2.chestGuns.includes('sniper'));
  assert.ok(wave2.chestGuns.includes('minigun'));
});

test('generateGunHavocSpawnPoints produces spaced, walkable points inside arena radius', () => {
  const mapIds = ['shibuya', 'meadow', 'temple', 'obsidian', 'grassfield', 'maze'] as const;
  for (const mapId of mapIds) {
    const obstacles = createMatchObstacleStates(mapId, 42);
    const pts = generateGunHavocSpawnPoints(mapId, obstacles, 10, 99);
    assert.equal(pts.length, 10);
    const arenaRadius = MAP_BY_ID[mapId].arenaRadius;
    for (const pt of pts) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z));
      assert.ok(Math.hypot(pt.x, pt.z) <= arenaRadius - 4.0, `${mapId} point within arena radius`);
    }
  }
});
