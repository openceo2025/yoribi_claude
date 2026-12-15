import { describe, expect, it } from 'vitest';
import { BONES, figureDef } from '../src/figure.ts';
import { CAST } from '../src/looks.ts';
import { PLACES, SPOTS } from '../src/places.ts';
import { MORE, POSE_SHEET, POSES } from '../src/poses.ts';
import { STYLE } from '../src/text.ts';

const bones = new Set(BONES.map((b) => b.name));
const look = CAST[0];
if (!look) throw new Error('CAST が空');
const def = figureDef({ look, seed: 1 });
const partNames = new Set([
  ...def.parts.map((p) => p.name),
  ...(def.sockets ?? []).map((s) => s.name),
]);

describe('ポーズ', () => {
  it('ポーズ表の名前は重ならない', () => {
    const keys = POSE_SHEET.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(POSE_SHEET.length).toBeGreaterThanOrEqual(20);
  });

  it('どのポーズも、ある骨と部品だけを動かす', () => {
    const all = [
      ...POSE_SHEET.map((p) => p.pose),
      ...Object.values(MORE).map((p) => (typeof p === 'function' ? p(1) : p)),
      POSES.standAs(3),
    ];
    for (const p of all) {
      for (const b of Object.keys(p.bones ?? {})) expect(bones.has(b)).toBe(true);
      for (const n of Object.keys(p.show ?? {})) expect(partNames.has(n)).toBe(true);
      for (const n of Object.keys(p.order ?? {})) expect(partNames.has(n)).toBe(true);
    }
  });
});

describe('場所', () => {
  it('場所ごとに六人の立つ所があり、手前（下）ほど大きい', () => {
    for (const k of PLACES) {
      const spots = [...SPOTS[k]];
      expect(spots.length).toBeGreaterThanOrEqual(6);
      for (const s of spots) {
        expect(s.x).toBeGreaterThanOrEqual(120);
        expect(s.x).toBeLessThanOrEqual(960);
        // 足もとは上下のはみ出しの中。顔は 1080×1920 の中（頭の高さはおよそ 330×s）
        expect(s.y).toBeLessThanOrEqual(2128);
        expect(s.y - 330 * s.s).toBeGreaterThan(0);
      }
      const byY = spots.sort((a, b) => a.y - b.y);
      // 奥の列（y が小さい）の平均の大きさ < 手前の列
      const half = Math.floor(byY.length / 2);
      const avg = (xs: typeof byY) => xs.reduce((a, b) => a + b.s, 0) / xs.length;
      expect(avg(byY.slice(0, half))).toBeLessThan(avg(byY.slice(half)));
    }
  });
});

describe('文字', () => {
  it('文字の大きさの下限（語り 48・要求 40・名前とひとこと 32）を守る', () => {
    expect(STYLE.narration.size).toBeGreaterThanOrEqual(48);
    expect(STYLE.request.size).toBeGreaterThanOrEqual(40);
    expect(STYLE.name.size).toBeGreaterThanOrEqual(32);
    expect(STYLE.note.size).toBeGreaterThanOrEqual(32);
    expect(STYLE.small.size).toBeGreaterThanOrEqual(32);
  });
  it('読みやすさのため、語り・要求・ひとことは線で太らせる', () => {
    for (const s of [STYLE.narration, STYLE.request, STYLE.note]) {
      expect(s.stroke ?? 0).toBeGreaterThan(0);
    }
  });
});
