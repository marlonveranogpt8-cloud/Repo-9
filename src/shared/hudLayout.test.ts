import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HUD_CONTROLS,
  HUD_CONTROL_IDS,
  applyHudPreset,
  createDefaultHudLayout,
  getHudControlDimensions,
  getHudViewportMetrics,
  sanitizeHudLayout,
} from './hudLayout.ts';

test('HUD layout includes all 16 movable controls including minimap and emote', () => {
  assert.equal(HUD_CONTROL_IDS.length, 16);
  assert.ok(HUD_CONTROL_IDS.includes('minimap'));
  assert.ok(HUD_CONTROL_IDS.includes('emote'));
  assert.ok(HUD_CONTROL_IDS.includes('joystick'));
  assert.ok(HUD_CONTROL_IDS.includes('m1'));
  assert.ok(HUD_CONTROL_IDS.includes('guard'));
  assert.ok(HUD_CONTROL_IDS.includes('jump'));
  assert.ok(HUD_CONTROL_IDS.includes('domain'));

  const def = createDefaultHudLayout();
  assert.equal(def.version, 1);
  assert.equal(def.customized, false);
  for (const id of HUD_CONTROL_IDS) {
    assert.deepEqual(def.controls[id], DEFAULT_HUD_CONTROLS[id]);
  }
});

test('sanitizeHudLayout clamps out-of-range coordinates, scales, and opacities cleanly', () => {
  const clean = sanitizeHudLayout({
    version: 1,
    customized: true,
    controls: {
      minimap: { xPct: -20, yPct: 120, scale: 3.5, opacity: 0.05 },
      emote: { xPct: 50.24, yPct: 80.16, scale: 1.256, opacity: 0.75 },
    },
  });
  assert.equal(clean.customized, true);
  assert.deepEqual(clean.controls.minimap, {
    xPct: 4,
    yPct: 94,
    scale: 1.5,
    opacity: 0.25,
  });
  assert.deepEqual(clean.controls.emote, {
    xPct: 50.2,
    yPct: 80.2,
    scale: 1.26,
    opacity: 0.75,
  });
  assert.deepEqual(clean.controls.m1, DEFAULT_HUD_CONTROLS.m1);
});

test('applyHudPreset creates expected customized flags for default, compact, and spread', () => {
  const def = applyHudPreset('default');
  assert.equal(def.customized, false);

  const compact = applyHudPreset('compact');
  assert.equal(compact.customized, true);
  assert.ok((compact.controls.m1?.scale ?? 1) < 1);

  const spread = applyHudPreset('spread');
  assert.equal(spread.customized, true);
  assert.ok((spread.controls.m1?.scale ?? 1) > 1);
});

test('getHudViewportMetrics and getHudControlDimensions match desktop, portrait, and landscape specs', () => {
  const desktop = getHudViewportMetrics(1440, 900, false);
  assert.equal(desktop.isDesktop, true);
  assert.equal(desktop.isCompactScreen, false);
  assert.equal(desktop.isNarrowPortrait, false);
  assert.deepEqual(getHudControlDimensions('minimap', desktop), { widthPx: 104, heightPx: 104, shape: 'square' });
  assert.deepEqual(getHudControlDimensions('domain', desktop), { widthPx: 56, heightPx: 56, shape: 'circle' });
  assert.deepEqual(getHudControlDimensions('emote', desktop), { widthPx: 48, heightPx: 48, shape: 'circle' });

  const portrait = getHudViewportMetrics(390, 844, true);
  assert.equal(portrait.isNarrowPortrait, true);
  assert.equal(portrait.isCompactScreen, true);
  assert.deepEqual(getHudControlDimensions('minimap', portrait), { widthPx: 76, heightPx: 76, shape: 'square' });
  assert.deepEqual(getHudControlDimensions('domain', portrait), { widthPx: 126, heightPx: 32, shape: 'pill' });
  assert.deepEqual(getHudControlDimensions('emote', portrait), { widthPx: 36, heightPx: 36, shape: 'circle' });
  assert.deepEqual(getHudControlDimensions('m1', portrait), { widthPx: 64, heightPx: 64, shape: 'circle' });

  const landscape = getHudViewportMetrics(844, 390, true);
  assert.equal(landscape.isNarrowPortrait, false);
  assert.equal(landscape.isCompactScreen, true);
  assert.deepEqual(getHudControlDimensions('minimap', landscape), { widthPx: 76, heightPx: 76, shape: 'square' });
  assert.deepEqual(getHudControlDimensions('domain', landscape), { widthPx: 126, heightPx: 32, shape: 'pill' });
  assert.deepEqual(getHudControlDimensions('emote', landscape), { widthPx: 44, heightPx: 44, shape: 'circle' });
  assert.deepEqual(getHudControlDimensions('m1', landscape), { widthPx: 80, heightPx: 80, shape: 'circle' });
});
