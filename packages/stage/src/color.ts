// 色の読み取りと補間。残る遠景（空の色、太陽の色）をページ間でなめらかに変えるのに使う。
//
//   lerpColor('#f0d8a0', 'rgb(200, 120, 80)', 0.5) // → 'rgba(…)'
//
// 受け取れる形：#rgb、#rrggbb、#rrggbbaa、rgb(r, g, b)、rgba(r, g, b, a)。

import { clamp, lerp } from './math.ts';

export type RGBA = [number, number, number, number];

export function parseColor(c: string): RGBA {
  const s = c.trim();
  if (s.startsWith('#')) {
    const h = s.slice(1);
    const full =
      h.length === 3 || h.length === 4
        ? h
            .split('')
            .map((x) => x + x)
            .join('')
        : h;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), full.length >= 8 ? n(6) / 255 : 1];
  }
  const m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const parts = (m[1] ?? '')
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  }
  throw new Error(`色を読めない: ${c}`);
}

export function formatColor([r, g, b, a]: RGBA): string {
  const R = Math.round(clamp(r, 0, 255));
  const G = Math.round(clamp(g, 0, 255));
  const B = Math.round(clamp(b, 0, 255));
  const A = +clamp(a, 0, 1).toFixed(3);
  return A >= 1 ? `rgb(${R}, ${G}, ${B})` : `rgba(${R}, ${G}, ${B}, ${A})`;
}

/** 2 色の間（t = 0..1）。sRGB のまま線形に混ぜる。 */
export function lerpColor(a: string, b: string, t: number): string {
  const x = parseColor(a);
  const y = parseColor(b);
  return formatColor([
    lerp(x[0], y[0], t),
    lerp(x[1], y[1], t),
    lerp(x[2], y[2], t),
    lerp(x[3], y[3], t),
  ]);
}

/** 色の不透明度を掛ける。 */
export function withAlpha(c: string, alpha: number): string {
  const x = parseColor(c);
  return formatColor([x[0], x[1], x[2], x[3] * alpha]);
}

/** 数・色・その入れ子（オブジェクト）を補間する。色は文字列として補間する。 */
export type Interpolatable = number | string | { readonly [k: string]: Interpolatable };

export function interpolate<T extends Interpolatable>(a: T, b: T, t: number): T {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, t) as T;
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return a;
    return lerpColor(a, b, t) as T;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const out: Record<string, Interpolatable> = {};
    for (const k of Object.keys(a)) {
      const av = a[k] as Interpolatable;
      const bv = (b as Record<string, Interpolatable>)[k];
      out[k] = bv === undefined ? av : interpolate(av, bv, t);
    }
    return out as T;
  }
  return (t < 0.5 ? a : b) as T;
}
