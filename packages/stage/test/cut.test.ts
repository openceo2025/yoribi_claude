import { describe, expect, it } from 'vitest';
import {
  circle,
  cutPaper,
  outline,
  parseSvgPath,
  pathBounds,
  pathContains,
  polygon,
  roundRect,
  tornEdge,
} from '../src/index.ts';

describe('cutPaper', () => {
  it('同じ seed なら同じ形', () => {
    const a = cutPaper(circle(100), { seed: 7 });
    const b = cutPaper(circle(100), { seed: 7 });
    expect(a.contours).toEqual(b.contours);
  });

  it('seed が違えば形も違う', () => {
    const a = cutPaper(circle(100), { seed: 7 });
    const b = cutPaper(circle(100), { seed: 8 });
    expect(a.contours).not.toEqual(b.contours);
  });

  it('facets の数だけ頂点ができ、元の円から jitter の範囲しか外れない', () => {
    const p = cutPaper(circle(100), { seed: 3, facets: 20, jitter: 3 });
    const c = p.contours[0] ?? [];
    expect(c.length / 2).toBe(20);
    for (let i = 0; i < c.length; i += 2) {
      const r = Math.hypot(c[i] ?? 0, c[i + 1] ?? 0);
      expect(r).toBeGreaterThan(96.9);
      expect(r).toBeLessThan(103.1);
    }
  });

  it('辺の長さが揃いすぎていない（機械の正多角形ではない）', () => {
    const c = cutPaper(circle(100), { seed: 5, facets: 24 }).contours[0] ?? [];
    const lens: number[] = [];
    for (let i = 0; i < c.length / 2; i++) {
      const j = (i + 1) % (c.length / 2);
      lens.push(
        Math.hypot((c[j * 2] ?? 0) - (c[i * 2] ?? 0), (c[j * 2 + 1] ?? 0) - (c[i * 2 + 1] ?? 0)),
      );
    }
    const mean = lens.reduce((a, b) => a + b) / lens.length;
    const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
    expect(sd / mean).toBeGreaterThan(0.08);
    expect(sd / mean).toBeLessThan(0.5);
  });

  it('jitter 0 の多角形は角を正確に残す', () => {
    const p = cutPaper(polygon([0, 0, 100, 0, 100, 100, 0, 100]), {
      seed: 1,
      jitter: 0,
      facets: 4,
    });
    const c = p.contours[0] ?? [];
    expect(c.slice(0, 2)).toEqual([0, 0]);
    expect(pathBounds(p)).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });

  it('角丸の四角、SVG のパスも切れる', () => {
    const r = cutPaper(roundRect(200, 100, 20), { seed: 2 });
    const b = pathBounds(r);
    expect(b.width).toBeGreaterThan(190);
    expect(b.width).toBeLessThan(210);
    const s = cutPaper('M 0 0 L 100 0 Q 120 50 100 100 L 0 100 Z', { seed: 2 });
    expect(pathContains(s, 50, 50)).toBe(true);
    expect(pathContains(s, -10, 50)).toBe(false);
  });
});

describe('tornEdge', () => {
  it('同じ seed なら同じ縁、外側へ広がる', () => {
    const base = outline(circle(100));
    const a = tornEdge(base, { seed: 4, roughness: 6 });
    const b = tornEdge(base, { seed: 4, roughness: 6 });
    expect(a.contours).toEqual(b.contours);
    const c = a.contours[0] ?? [];
    let min = Infinity;
    for (let i = 0; i < c.length; i += 2) min = Math.min(min, Math.hypot(c[i] ?? 0, c[i + 1] ?? 0));
    expect(min).toBeGreaterThan(100);
  });
});

describe('parseSvgPath', () => {
  it('相対座標と弧を読む', () => {
    const p = parseSvgPath('m 10 10 h 80 v 80 h -80 z');
    expect(pathBounds(p)).toEqual({ x: 10, y: 10, width: 80, height: 80 });
    const arc = parseSvgPath('M -15 0 A 15 15 0 0 1 15 0 L 15 50 L -15 50 Z');
    const b = pathBounds(arc);
    expect(b.y).toBeCloseTo(-15, 0);
  });
});
