import { describe, expect, it } from 'vitest';
import { Clock, ease, keyframes, quantize, tween } from '../src/index.ts';

describe('Clock', () => {
  it('advance を細かく重ねても、seek しても同じ時刻', () => {
    const a = new Clock();
    for (let i = 0; i < 120; i++) a.advance(1000 / 60);
    const b = new Clock();
    b.seek(2000);
    expect(a.time).toBeCloseTo(b.time, 6);
  });

  it('rate 0 で止まる', () => {
    const c = new Clock(5);
    c.rate = 0;
    c.advance(100);
    expect(c.time).toBe(5);
  });
});

describe('tween / keyframes', () => {
  it('遅延・イージング・往復の繰り返し', () => {
    const tw = tween({ from: 0, to: 10, duration: 100, delay: 50, repeat: 1, yoyo: true });
    expect(tw.valueAt(0)).toBe(0);
    expect(tw.valueAt(100)).toBe(5);
    expect(tw.valueAt(149.999)).toBeCloseTo(10, 2);
    expect(tw.valueAt(200)).toBe(5);
    expect(tw.valueAt(1000)).toBe(0);
    expect(tw.end).toBe(250);
    const e = tween({ from: 0, to: 1, duration: 100, ease: ease.inQuad });
    expect(e.valueAt(50)).toBeCloseTo(0.25);
  });

  it('seek の順番に関係なく同じ値（状態を持たない）', () => {
    const k = keyframes(
      [
        { t: 0, v: 0 },
        { t: 100, v: 10, ease: ease.outCubic },
        { t: 300, v: 0 },
      ],
      { loop: true },
    );
    const forward = [0, 50, 120, 250, 410].map((t) => k.valueAt(t));
    const backward = [410, 250, 120, 50, 0].map((t) => k.valueAt(t)).reverse();
    expect(forward).toEqual(backward);
    expect(k.valueAt(350)).toBe(k.valueAt(50));
  });

  it('コマ打ちは次の刻みまで同じ時刻を保つ', () => {
    expect(quantize(0, 12)).toBe(0);
    expect(quantize(83, 12)).toBe(0);
    expect(quantize(84, 12)).toBeCloseTo(83.333, 2);
    expect(quantize(1000, 12)).toBeCloseTo(1000, 6);
    expect(quantize(37, null)).toBe(37);
  });
});
