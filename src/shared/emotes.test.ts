import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_EMOTE_IDS,
  DEFAULT_EQUIPPED_EMOTES,
  EMOTE_BY_ID,
  EMOTES,
  MAX_EQUIPPED_EMOTES,
  STARTER_EMOTE_IDS,
  assignEmoteWheelSlot,
  purchaseEmote,
  sanitizeEquippedEmotes,
  sanitizeUnlockedEmotes,
} from './emotes.ts';
import {
  EMOTE_WHEEL_DEADZONE_PX,
  resolveEmoteWheelSlice,
} from '../components/EmoteWheelOverlay.tsx';

test('All 12 animated 3D taunt emotes exist with 4 free starters and 8 shop emotes', () => {
  assert.equal(EMOTES.length, 12);
  assert.equal(ALL_EMOTE_IDS.length, 12);
  assert.deepEqual(STARTER_EMOTE_IDS, [
    'take_the_l',
    'point_laugh',
    'bring_it_on',
    'slow_clap',
  ]);
  for (const id of STARTER_EMOTE_IDS) {
    assert.equal(EMOTE_BY_ID[id].price, 0);
    assert.equal(EMOTE_BY_ID[id].isStarter, true);
  }

  const paid = EMOTES.filter((e) => !e.isStarter);
  assert.equal(paid.length, 8);
  assert.equal(EMOTE_BY_ID.crybaby.price, 500);
  assert.equal(EMOTE_BY_ID.yawn_stretch.price, 500);
  assert.equal(EMOTE_BY_ID.sweep_trash.price, 750);
  assert.equal(EMOTE_BY_ID.throat_slash.price, 750);
  assert.equal(EMOTE_BY_ID.sip_tea.price, 1000);
  assert.equal(EMOTE_BY_ID.cossack_kick.price, 1000);
  assert.equal(EMOTE_BY_ID.double_bicep.price, 1250);
  assert.equal(EMOTE_BY_ID.boss_hover.price, 1500);
});

test('purchaseEmote enforces coin balance and duplicate unlock protection', () => {
  const startUnlocked = sanitizeUnlockedEmotes([]);
  assert.deepEqual(startUnlocked, STARTER_EMOTE_IDS);

  // Starter already owned
  const dupStarter = purchaseEmote(2000, startUnlocked, 'take_the_l');
  assert.equal(dupStarter.ok, false);

  // Insufficient coins for Boss Hover (1500)
  const lowCoins = purchaseEmote(1400, startUnlocked, 'boss_hover');
  assert.equal(lowCoins.ok, false);

  // Valid purchase
  const bought = purchaseEmote(1600, startUnlocked, 'boss_hover');
  assert.equal(bought.ok, true);
  if (bought.ok) {
    assert.equal(bought.coins, 100);
    assert.ok(bought.unlockedEmotes.includes('boss_hover'));

    // Already unlocked cannot be purchased again
    const repeat = purchaseEmote(5000, bought.unlockedEmotes, 'boss_hover');
    assert.equal(repeat.ok, false);
  }
});

test('assignEmoteWheelSlot and sanitizers maintain 6 valid equipped slots', () => {
  const defaultWheel = sanitizeEquippedEmotes(undefined, []);
  assert.equal(defaultWheel.length, MAX_EQUIPPED_EMOTES);
  assert.deepEqual(defaultWheel, DEFAULT_EQUIPPED_EMOTES);

  // Cannot equip locked emote
  const lockedRes = assignEmoteWheelSlot(defaultWheel, STARTER_EMOTE_IDS, 2, 'sip_tea');
  assert.equal(lockedRes.ok, false);

  // Invalid slot bounds rejected
  const badSlot = assignEmoteWheelSlot(defaultWheel, ['sip_tea'], 6, 'sip_tea');
  assert.equal(badSlot.ok, false);

  // Valid equip into slot 4
  const validEquip = assignEmoteWheelSlot(defaultWheel, ['sip_tea', 'double_bicep'], 4, 'double_bicep');
  assert.equal(validEquip.ok, true);
  if (validEquip.ok) {
    assert.equal(validEquip.equippedEmotes[4], 'double_bicep');
    assert.equal(validEquip.equippedEmotes.length, 6);
  }

  // Sanitizing drops tampered/locked ids back to default fallback
  const sanitized = sanitizeEquippedEmotes(
    ['boss_hover', 'not_real', 'slow_clap', 'take_the_l', 'bring_it_on', 'point_laugh'],
    STARTER_EMOTE_IDS
  );
  assert.equal(sanitized[0], DEFAULT_EQUIPPED_EMOTES[0]);
  assert.equal(sanitized[1], DEFAULT_EQUIPPED_EMOTES[1]);
  assert.equal(sanitized[2], 'slow_clap');
});

test('resolveEmoteWheelSlice respects deadzone and maps clockwise 12-oclock sectors', () => {
  assert.equal(resolveEmoteWheelSlice(0, 0), null);
  assert.equal(resolveEmoteWheelSlice(EMOTE_WHEEL_DEADZONE_PX - 2, 0), null);

  // 12 o'clock (0, -80) -> slice 0
  assert.equal(resolveEmoteWheelSlice(0, -80), 0);
  // ~2 o'clock (+70, -40) -> slice 1
  assert.equal(resolveEmoteWheelSlice(70, -40), 1);
  // ~4 o'clock (+70, +40) -> slice 2
  assert.equal(resolveEmoteWheelSlice(70, 40), 2);
  // 6 o'clock (0, +80) -> slice 3
  assert.equal(resolveEmoteWheelSlice(0, 80), 3);
  // ~8 o'clock (-70, +40) -> slice 4
  assert.equal(resolveEmoteWheelSlice(-70, 40), 4);
  // ~10 o'clock (-70, -40) -> slice 5
  assert.equal(resolveEmoteWheelSlice(-70, -40), 5);
});
