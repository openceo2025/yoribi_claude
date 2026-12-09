// 時間の関数としてのアニメーション。
//
// ここにあるものは、すべて「時刻 t（ミリ秒）を渡すと値が決まる」純粋な関数。
// 状態を持たないので、時計を飛ばしても（seek）巻き戻しても、同じ時刻なら同じ値になる。

import { clamp, lerp } from './math.ts';

export type Ease = (u: number) => number;

export const ease = {
  linear: (u: number) => u,
  inQuad: (u: number) => u * u,
  outQuad: (u: number) => 1 - (1 - u) * (1 - u),
  inOutQuad: (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2),
  inCubic: (u: number) => u * u * u,
  outCubic: (u: number) => 1 - (1 - u) ** 3,
  inOutCubic: (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
  inOutSine: (u: number) => -(Math.cos(Math.PI * u) - 1) / 2,
  /** 少し行き過ぎて戻る。s は行き過ぎの強さ。 */
  outBack:
    (s = 1.70158) =>
    (u: number) =>
      1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2,
  /** n 段の階段（コマ送りの補間）。 */
  steps: (n: number) => (u: number) => Math.min(1, Math.floor(u * n) / n),
} as const;

export interface TweenOptions {
  from: number;
  to: number;
  /** 1 回ぶんの長さ（ms） */
  duration: number;
  /** 始まりの時刻（ms）。既定 0 */
  start?: number;
  /** 始まりからさらに待つ時間（ms） */
  delay?: number;
  ease?: Ease;
  /** 繰り返す回数（最初の 1 回を含まない）。Infinity で無限 */
  repeat?: number;
  /** 繰り返すたびに往復する */
  yoyo?: boolean;
}

export interface Tween {
  /** 時刻 t での値 */
  valueAt(t: number): number;
  /** 時刻 t での、現在の 1 回ぶんの進み具合 0..1（イージング前） */
  progressAt(t: number): number;
  /** すべて終わる時刻（無限なら Infinity） */
  readonly end: number;
}

export function tween(o: TweenOptions): Tween {
  const start = (o.start ?? 0) + (o.delay ?? 0);
  const dur = Math.max(1e-6, o.duration);
  const repeat = o.repeat ?? 0;
  const e = o.ease ?? ease.linear;
  const end = start + dur * (repeat + 1);
  const phase = (t: number): [number, number] => {
    if (t <= start) return [0, 0];
    if (t >= end) return [repeat, 1];
    const k = (t - start) / dur;
    const cycle = Math.floor(k);
    return [cycle, k - cycle];
  };
  return {
    end,
    progressAt: (t) => phase(t)[1],
    valueAt(t) {
      const [cycle, u] = phase(t);
      const uu = o.yoyo && cycle % 2 === 1 ? 1 - u : u;
      return lerp(o.from, o.to, e(uu));
    },
  };
}

export interface Key {
  /** 時刻（ms） */
  t: number;
  v: number;
  /** この鍵から次の鍵までのイージング */
  ease?: Ease;
}

export interface Track {
  valueAt(t: number): number;
  readonly duration: number;
}

/**
 * キーフレームのトラック。鍵は時刻順に並べる。
 * loop を true にすると、最後の鍵の時刻を周期として繰り返す（最後の鍵は最初の鍵と同じ値にしておく）。
 */
export function keyframes(
  keys: readonly Key[],
  opts: { loop?: boolean; start?: number } = {},
): Track {
  if (keys.length === 0) throw new Error('keyframes: 鍵が 1 つもない');
  const first = keys[0] as Key;
  const last = keys[keys.length - 1] as Key;
  const duration = last.t - first.t;
  const start = opts.start ?? 0;
  return {
    duration,
    valueAt(t) {
      let local = t - start;
      if (opts.loop && duration > 0) {
        local = first.t + ((((local - first.t) % duration) + duration) % duration);
      }
      if (local <= first.t) return first.v;
      if (local >= last.t) return last.v;
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i] as Key;
        const b = keys[i + 1] as Key;
        if (local < b.t) {
          const u = clamp((local - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
          return lerp(a.v, b.v, (a.ease ?? ease.linear)(u));
        }
      }
      return last.v;
    },
  };
}

// ---------------------------------------------------------------------------
// 再生の質：なめらか／コマ打ち

/**
 * 再生のコマ数。
 * - `null` … なめらか（時刻をそのまま使う）
 * - 数値 … コマ打ち。その fps の刻みに時刻を切り下げ、次の刻みまで姿勢を保持する（12 なら 2 コマ打ち相当）
 * - `undefined`（Node の frameRate を指定しないとき）… 親から受け継ぐ
 */
export type FrameRate = number | null;

/** 時刻をコマの刻みに切り下げる。 */
export function quantize(t: number, fps: FrameRate): number {
  if (fps === null || fps <= 0) return t;
  const step = 1000 / fps;
  return Math.floor(t / step + 1e-9) * step;
}

/** 時刻が何コマ目か（コマ打ちでない場合は 60fps で数える）。絵柄の「コマごとの揺らぎ」の seed に使う。 */
export function frameIndex(t: number, fps: FrameRate): number {
  return Math.floor(t / (1000 / (fps ?? 60)) + 1e-9);
}
