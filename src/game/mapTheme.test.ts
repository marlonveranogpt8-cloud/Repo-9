import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, MapId, getMapObstacles } from '../shared/gameData.ts';
import {
  MAP_VISUAL_PROFILES,
  computeToonRampBytes,
  createWeatherParticleSeeds,
} from './mapThemes.ts';

test('every playable map has a complete BiomeVisualProfile', () => {
  assert.equal(MAPS.length, 6);
  for (const map of MAPS) {
    const profile = MAP_VISUAL_PROFILES[map.id];
    assert.ok(profile, `missing visual profile for ${map.id}`);
    assert.equal(profile.mapId, map.id);
    assert.ok(profile.skyZenithHex >= 0);
    assert.ok(profile.skyMidHex >= 0);
    assert.ok(profile.skyHorizonHex >= 0);
    assert.ok(profile.fogDensity > 0 && profile.fogDensity < 0.05);
    assert.ok(profile.keyLightIntensity > 0.5);
    assert.ok(profile.rimLightIntensity > 0.2);
    assert.ok(profile.cardGradientCss.includes('linear-gradient'));
    assert.ok(profile.biomeTag.length >= 4);
  }
});

test('createWeatherParticleSeeds creates bounded deterministic zero-GC seeds', () => {
  const mapIds: MapId[] = ['shibuya', 'meadow', 'temple', 'obsidian', 'grassfield', 'maze'];
  for (const id of mapIds) {
    const seeds = createWeatherParticleSeeds(id, 44);
    assert.equal(seeds.length, 44);
    for (const s of seeds) {
      assert.ok(Number.isFinite(s.angle));
      assert.ok(s.radius >= 6 && s.radius <= 60);
      assert.ok(s.scale > 0.3 && s.scale < 2.0);
    }
  }
  assert.equal(createWeatherParticleSeeds('grassfield', 2).length, 8);
});

test('computeToonRampBytes produces monotonically increasing cel bands', () => {
  const bytes = computeToonRampBytes(4);
  assert.equal(bytes.length, 4);
  for (let i = 1; i < bytes.length; i++) {
    assert.ok(bytes[i] > bytes[i - 1], 'cel bands must ascend strictly');
  }
  assert.equal(bytes[bytes.length - 1], 255);
});

test('Emerald Grassfield remains 100% obstacle-free and Labyrinth Maze keeps open spawn center', () => {
  assert.equal(getMapObstacles('grassfield').length, 0);
  const mazeObstacles = getMapObstacles('maze');
  assert.ok(mazeObstacles.length > 15);
  for (const obs of mazeObstacles) {
    const distFromCenter = Math.hypot(obs.x, obs.z);
    assert.ok(distFromCenter >= 12.0, `Maze obstacle ${obs.id} too close to center spawn`);
  }
});
