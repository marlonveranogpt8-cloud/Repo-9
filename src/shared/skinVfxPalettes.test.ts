import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FighterId, SkinId } from './gameData.ts';
import {
  SKIN_VFX_PALETTES,
  resolveEventSkinPalette,
  resolveSkinVfxPalette,
} from './skinVfxPalettes.ts';

const FIGHTERS: FighterId[] = ['marjohn', 'prime', 'damen', 'khen', 'jm'];
const SKINS: SkinId[] = ['classic', 'special', 'ascended'];

describe('SKIN_VFX_PALETTES', () => {
  it('defines palettes for all 5 fighters x 3 skins', () => {
    for (const fighterId of FIGHTERS) {
      for (const skinId of SKINS) {
        const pal = SKIN_VFX_PALETTES[fighterId][skinId];
        assert.ok(pal, `Missing palette for ${fighterId}/${skinId}`);
        assert.equal(pal.fighterId, fighterId);
        assert.equal(pal.skinId, skinId);
        assert.ok(pal.primaryCss.startsWith('#') && pal.primaryCss.length === 7);
        assert.ok(pal.secondaryCss.startsWith('#') && pal.secondaryCss.length === 7);
      }
    }
  });

  it('has zero overlapping primaryHex colors across all 15 fighter-skin pairs', () => {
    const seen = new Map<number, string>();
    for (const fighterId of FIGHTERS) {
      for (const skinId of SKINS) {
        const pal = SKIN_VFX_PALETTES[fighterId][skinId];
        const key = `${fighterId}/${skinId}`;
        assert.ok(
          !seen.has(pal.primaryHex),
          `Duplicate primaryHex 0x${pal.primaryHex.toString(16)} between ${seen.get(pal.primaryHex)} and ${key}`
        );
        seen.set(pal.primaryHex, key);
      }
    }
    assert.equal(seen.size, 15);
  });

  it('keeps each fighter skins distinct across classic, special, and ascended', () => {
    for (const fighterId of FIGHTERS) {
      const c = resolveSkinVfxPalette(fighterId, 'classic');
      const s = resolveSkinVfxPalette(fighterId, 'special');
      const a = resolveSkinVfxPalette(fighterId, 'ascended');
      assert.notEqual(c.primaryHex, s.primaryHex);
      assert.notEqual(c.primaryHex, a.primaryHex);
      assert.notEqual(s.primaryHex, a.primaryHex);
    }
  });

  it('preserves Damen Ascended Obsidian Emo pitch-black & silver identity', () => {
    const pal = resolveSkinVfxPalette('damen', 'ascended');
    assert.equal(pal.primaryHex, 0x09090b);
    assert.equal(pal.coreHex, 0xcbd5e1);
    assert.equal(pal.additiveHex, 0xcbd5e1);
    assert.equal(pal.isDarkCore, true);
  });

  it('falls back safely for undefined fighter/skin or custom fallback hex', () => {
    const fallback = resolveSkinVfxPalette(undefined, undefined);
    assert.equal(fallback.fighterId, 'marjohn');
    assert.equal(fallback.skinId, 'classic');

    const eventFallback = resolveEventSkinPalette(undefined, undefined, 0x123456);
    assert.equal(eventFallback.primaryHex, 0x123456);
    assert.equal(eventFallback.primaryCss, '#123456');
  });
});
