import { describe, expect, it } from 'vitest';
import {
  BODY_STYLES,
  CLOTH_COLORS,
  colorDistance,
  HAIR_COLORS,
  HAIR_STYLES,
  islandCast,
  ITEM_KINDS,
  MIN_CONTRAST,
  randomLook,
  SKINS,
} from '../src/looks.ts';

const cloths = new Set<string>(Object.values(CLOTH_COLORS));

describe('姿を決める（randomLook）', () => {
  it('同じ seed なら同じ姿', () => {
    for (let s = 0; s < 50; s++) expect(randomLook(s, 'a')).toEqual(randomLook(s, 'a'));
  });

  it('部品と色は一覧の中から選ばれ、服は肌と、髪は服と近すぎない', () => {
    for (let s = 0; s < 500; s++) {
      const l = randomLook(s, 'a');
      expect(SKINS).toContain(l.skin);
      expect(HAIR_STYLES).toContain(l.hair.style);
      expect(BODY_STYLES).toContain(l.clothes.style);
      expect(ITEM_KINDS).toContain(l.item.kind);
      expect(cloths.has(l.clothes.color)).toBe(true);
      if (l.hair.style === 'hood') expect(cloths.has(l.hair.color)).toBe(true);
      else expect(HAIR_COLORS as readonly string[]).toContain(l.hair.color);
      expect(colorDistance(l.clothes.color, l.skin)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(colorDistance(l.hair.color, l.clothes.color)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      // 頭巾の上には帽子・葉・はちまきを載せない
      if (l.hair.style === 'hood') expect(['hat', 'leaf', 'band']).not.toContain(l.item.kind);
      expect(l.self).toBeUndefined();
    }
  });

  it('姿は性別の記号を持たない（姿の項目は、肌・髪・服・持ち物だけ）', () => {
    for (let s = 0; s < 50; s++) {
      expect(Object.keys(randomLook(s, 'a')).sort()).toEqual(
        ['clothes', 'hair', 'item', 'name', 'skin'].sort(),
      );
    }
  });

  it('いろいろな姿が出る（300 人で、組み合わせが 200 通り以上）', () => {
    const keys = new Set<string>();
    for (let s = 0; s < 300; s++) {
      const l = randomLook(s, 'a');
      keys.add(`${l.skin}${l.hair.style}${l.hair.color}${l.clothes.style}${l.clothes.color}`);
    }
    expect(keys.size).toBeGreaterThan(200);
  });
});

describe('島の六人（islandCast）', () => {
  const names = ['1', '2', '3', '4', '5', '6'];
  it('髪の形・服の形・服の色が、六人で重ならない', () => {
    for (let s = 0; s < 100; s++) {
      const six = islandCast(s, names, 2);
      expect(new Set(six.map((l) => l.hair.style)).size).toBe(6);
      expect(new Set(six.map((l) => l.clothes.style)).size).toBe(6);
      expect(new Set(six.map((l) => l.clothes.color)).size).toBe(6);
      expect(six.filter((l) => l.self).length).toBe(1);
      expect(six[2]?.self).toBe(true);
    }
  });
});
