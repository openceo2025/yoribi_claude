// seed つきの乱数。同じ seed なら同じ列が出る。Math.random は使わない。

/** 32bit の整数ハッシュ。いくつ値を混ぜても同じ入力なら同じ結果。 */
export function hash(...values: (number | string)[]): number {
  let h = 0x811c9dc5;
  for (const v of values) {
    if (typeof v === 'number') {
      h = mix(h ^ (v | 0));
      h = mix(h ^ Math.floor((v - Math.floor(v)) * 0x7fffffff));
    } else {
      for (let i = 0; i < v.length; i++) h = mix(h ^ v.charCodeAt(i));
    }
  }
  return h >>> 0;
}

function mix(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export interface Rand {
  /** [0, 1) */
  (): number;
  /** [lo, hi) */
  range(lo: number, hi: number): number;
  /** [-1, 1) */
  signed(): number;
  int(lo: number, hiExclusive: number): number;
}

/** mulberry32。 */
export function rng(seed: number): Rand {
  let s = seed >>> 0;
  const next = (() => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rand;
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.signed = () => next() * 2 - 1;
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo));
  return next;
}

/** なめらかな 1 次元の値ノイズ。seed と位置 x から [-1, 1]。 */
export function noise1(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = (hash(seed, i) / 4294967296) * 2 - 1;
  const b = (hash(seed, i + 1) / 4294967296) * 2 - 1;
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}
