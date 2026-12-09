// ポーズ。骨ごとの角度（度）と、根の位置の組。
//
// ポーズの値はすべて「骨の休みの姿勢からの差」。書いていない骨は休みの姿勢（角度 0、拡縮 1）。
// だから、片腕だけを書いたポーズを、別のポーズの上に重ねられる。

import { ease as easing, type Ease } from './anim.ts';
import { clamp, lerp } from './math.ts';

export interface BonePose {
  /** 度。正は画面で時計回り */
  angle?: number;
  /** 関節の位置のずれ（親の骨の座標） */
  x?: number;
  y?: number;
  /** 骨の縦横別の拡縮（子の骨にも効く） */
  sx?: number;
  sy?: number;
}

export interface Pose {
  /** 根（リグ全体）の位置と傾き（度） */
  root?: { x?: number; y?: number; angle?: number };
  /** 骨の名前 → 角度（数だけ書けば angle）または BonePose */
  bones?: Record<string, number | BonePose>;
  /** 部品・ソケットの名前 → 重ね順 z（腕を胴の前に出す、後ろに回す） */
  order?: Record<string, number>;
  /** 部品の名前 → 表示するか（まばたき、手の形の差し替え） */
  show?: Record<string, boolean>;
}

export type FullBone = Required<BonePose>;

const REST: FullBone = { angle: 0, x: 0, y: 0, sx: 1, sy: 1 };

export function boneOf(p: Pose, name: string): FullBone {
  const b = p.bones?.[name];
  if (b === undefined) return REST;
  if (typeof b === 'number') return { ...REST, angle: b };
  return {
    angle: b.angle ?? 0,
    x: b.x ?? 0,
    y: b.y ?? 0,
    sx: b.sx ?? 1,
    sy: b.sy ?? 1,
  };
}

function rootOf(p: Pose) {
  return { x: p.root?.x ?? 0, y: p.root?.y ?? 0, angle: p.root?.angle ?? 0 };
}

const boneNames = (...poses: Pose[]) => new Set(poses.flatMap((p) => Object.keys(p.bones ?? {})));

const lerpBone = (a: FullBone, b: FullBone, t: number): FullBone => ({
  angle: lerp(a.angle, b.angle, t),
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  sx: lerp(a.sx, b.sx, t),
  sy: lerp(a.sy, b.sy, t),
});

/** 離散の値（重ね順、表示）は、t が半分を越えたら b を採る。 */
function pickDiscrete<T>(
  a: Record<string, T> | undefined,
  b: Record<string, T> | undefined,
  t: number,
) {
  if (!a && !b) return undefined;
  return t < 0.5 ? { ...b, ...a } : { ...a, ...b };
}

function withDiscrete(
  p: Pose,
  order: Record<string, number> | undefined,
  show: Record<string, boolean> | undefined,
): Pose {
  if (order) p.order = order;
  if (show) p.show = show;
  return p;
}

/** a から b へ t（0..1）だけ補間する。 */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const ra = rootOf(a);
  const rb = rootOf(b);
  const bones: Record<string, FullBone> = {};
  for (const n of boneNames(a, b)) bones[n] = lerpBone(boneOf(a, n), boneOf(b, n), t);
  return withDiscrete(
    {
      root: { x: lerp(ra.x, rb.x, t), y: lerp(ra.y, rb.y, t), angle: lerp(ra.angle, rb.angle, t) },
      bones,
    },
    pickDiscrete(a.order, b.order, t),
    pickDiscrete(a.show, b.show, t),
  );
}

/**
 * base の上に top を重ねる（上書き）。top に書いてある骨だけが、weight の割合で top に寄る。
 * 例：座る（base）＋片手を上げる（top：腕の骨だけ）。
 */
export function overlayPose(base: Pose, top: Pose, weight = 1): Pose {
  const w = clamp(weight, 0, 1);
  const bones: Record<string, FullBone> = {};
  for (const n of boneNames(base)) bones[n] = boneOf(base, n);
  for (const n of boneNames(top)) bones[n] = lerpBone(boneOf(base, n), boneOf(top, n), w);
  const rb = rootOf(base);
  let root = rb;
  if (top.root) {
    const rt = rootOf(top);
    root = {
      x: top.root.x === undefined ? rb.x : lerp(rb.x, rt.x, w),
      y: top.root.y === undefined ? rb.y : lerp(rb.y, rt.y, w),
      angle: top.root.angle === undefined ? rb.angle : lerp(rb.angle, rt.angle, w),
    };
  }
  return withDiscrete(
    { root, bones },
    pickDiscrete(base.order, top.order, w),
    pickDiscrete(base.show, top.show, w),
  );
}

/**
 * base に delta を足す（加算）。角度と位置は足し、拡縮は掛ける。weight で delta を弱められる。
 * 呼吸や揺れなどの「待機動作」はこれで重ねる。
 */
export function addPose(base: Pose, delta: Pose, weight = 1): Pose {
  const bones: Record<string, FullBone> = {};
  for (const n of boneNames(base, delta)) {
    const a = boneOf(base, n);
    const d = boneOf(delta, n);
    bones[n] = {
      angle: a.angle + d.angle * weight,
      x: a.x + d.x * weight,
      y: a.y + d.y * weight,
      sx: a.sx * lerp(1, d.sx, weight),
      sy: a.sy * lerp(1, d.sy, weight),
    };
  }
  const ra = rootOf(base);
  const rd = rootOf(delta);
  return withDiscrete(
    {
      root: {
        x: ra.x + rd.x * weight,
        y: ra.y + rd.y * weight,
        angle: ra.angle + rd.angle * weight,
      },
      bones,
    },
    pickDiscrete(base.order, delta.order, weight),
    pickDiscrete(base.show, delta.show, weight),
  );
}

export interface PoseLayer {
  pose: Pose;
  weight?: number;
  /** 'override'（既定）は上書き、'additive' は加算 */
  mode?: 'override' | 'additive';
}

/** 複数のポーズを下から順に重ねる。最初の層が土台。 */
export function blendPoses(layers: readonly PoseLayer[]): Pose {
  let p: Pose = {};
  for (const l of layers) {
    p =
      l.mode === 'additive'
        ? addPose(p, l.pose, l.weight ?? 1)
        : overlayPose(p, l.pose, l.weight ?? 1);
  }
  return p;
}

// ---------------------------------------------------------------------------
// 時間で変わるポーズ（クリップ）

/** 時刻からポーズが決まるもの。t はクリップを始めてからの時間（ms）。 */
export interface PoseSource {
  poseAt(t: number): Pose;
  /** 1 周の長さ（ms）。止まったポーズは 0 */
  readonly duration: number;
}

/** 止まったポーズ。 */
export const still = (pose: Pose): PoseSource => ({ poseAt: () => pose, duration: 0 });

/** 時刻の関数から。 */
export const poseFn = (f: (t: number) => Pose, duration = 0): PoseSource => ({
  poseAt: f,
  duration,
});

export interface PoseKey {
  t: number;
  pose: Pose;
  /** この鍵から次の鍵までのイージング */
  ease?: Ease;
}

/**
 * キーフレームのポーズ。loop なら最後の鍵の時刻を周期として繰り返す
 * （歩きのように、最後の鍵を最初の鍵と同じポーズにしておく）。
 */
export function poseClip(keys: readonly PoseKey[], opts: { loop?: boolean } = {}): PoseSource {
  if (keys.length === 0) throw new Error('poseClip: 鍵が 1 つもない');
  const first = keys[0] as PoseKey;
  const last = keys[keys.length - 1] as PoseKey;
  const duration = last.t - first.t;
  return {
    duration,
    poseAt(t) {
      let local = t;
      if (opts.loop && duration > 0) {
        local = first.t + ((((t - first.t) % duration) + duration) % duration);
      }
      if (local <= first.t) return first.pose;
      if (local >= last.t) return last.pose;
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i] as PoseKey;
        const b = keys[i + 1] as PoseKey;
        if (local < b.t) {
          const u = (local - a.t) / Math.max(1e-6, b.t - a.t);
          return lerpPose(a.pose, b.pose, (a.ease ?? easing.linear)(u));
        }
      }
      return last.pose;
    },
  };
}
