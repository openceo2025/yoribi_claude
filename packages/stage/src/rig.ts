// リグ。骨の木に紙の部品を付けて、ポーズで動かす。
//
//   const rig = new Rig(def);          // 骨・部品・ソケットの定義から
//   rig.play(poseClip(...));           // 土台の動き
//   rig.setLayer('wave', still(raise)); // 上に重ねる動き（片手を上げる）
//   rig.addIdle(breathe());            // 待機動作（加算）
//   rig.facing = -1;                   // 左向き
//
// 部品は骨の木の中ではなく、リグの直下に平らに並ぶ。だから重ね順（z）を
// ポーズごとに自由に入れ替えられる（腕を胴の前に出す／後ろに回す）。

import { ease as easing, type Ease } from './anim.ts';
import { apply, compose, deg, identity, multiply, type Mat } from './math.ts';
import type { Material } from './material.ts';
import { Group, Shape } from './node.ts';
import type { PaperPath } from './path.ts';
import {
  addPose,
  boneOf,
  lerpPose,
  overlayPose,
  still,
  type Pose,
  type PoseSource,
} from './pose.ts';
import { hash, rng } from './random.ts';

export interface BoneDef {
  name: string;
  /** 親の骨。省略すると根に付く */
  parent?: string;
  /** 関節の位置（親の骨の座標。根に付く骨はリグの座標） */
  x?: number;
  y?: number;
  /** 休みの角度（度） */
  angle?: number;
  /** 骨の長さ（デバッグ表示だけに使う） */
  length?: number;
}

export interface PartDef {
  name: string;
  /** 付ける骨 */
  bone: string;
  /** 骨の座標で描く形（関節＝骨の原点） */
  path: PaperPath;
  material: Material;
  /** 重ね順（大きいほど手前） */
  z?: number;
  /** 骨の座標での位置・角度（度）・拡縮のずれ */
  x?: number;
  y?: number;
  angle?: number;
  scaleX?: number;
  scaleY?: number;
  /** 既定で表示するか（差し替え用の部品は false にしておく） */
  visible?: boolean;
  /** pick の対象にするか（既定 false。ふつうはリグ全体を対象にする） */
  interactive?: boolean;
}

export interface SocketDef {
  name: string;
  bone: string;
  /** 骨の座標での取り付け点と角度（度） */
  x?: number;
  y?: number;
  angle?: number;
  /** 持たせたものの重ね順 */
  z?: number;
}

export interface RigDef {
  bones: readonly BoneDef[];
  parts: readonly PartDef[];
  sockets?: readonly SocketDef[];
}

/** 待機動作：時刻と seed から、加算するポーズを返す。 */
export type Idle = (t: number, seed: number) => Pose;

export interface PlayOptions {
  /** 始まりの時刻（ms）。省略時はリグの最後の時刻 */
  at?: number;
  /** 前の動きからの移り変わりの長さ（ms）。0 で即座に切り替え */
  blend?: number;
  ease?: Ease;
}

export interface LayerOptions extends PlayOptions {
  weight?: number;
  mode?: 'override' | 'additive';
}

interface Playing {
  source: PoseSource;
  start: number;
}

interface Layer {
  source: PoseSource;
  start: number;
  weight: number;
  mode: 'override' | 'additive';
  fade: number;
  ease: Ease;
  stop: number | null;
}

/**
 * コマ打ちのときの「置き直し」の揺らぎ。1 コマごとに、骨の角度と根の位置をわずかに変える。
 * なめらか再生のときは効かない。
 */
export interface Boil {
  /** 角度の揺らぎ（度） */
  angle: number;
  /** 根の位置の揺らぎ（単位） */
  offset: number;
}

export class Rig extends Group {
  readonly def: RigDef;
  /** 1 で右向き（定義どおり）、-1 で左右反転 */
  facing: 1 | -1 = 1;
  boil: Boil | null = null;
  /** 最後に決まったポーズ（読むだけ） */
  pose: Pose = {};

  private readonly bones: readonly BoneDef[];
  private readonly boneIndex = new Map<string, number>();
  private readonly boneMats: Mat[];
  private readonly parts = new Map<string, Shape>();
  private readonly partDefs = new Map<string, PartDef>();
  private readonly sockets = new Map<string, Group>();
  private readonly socketDefs = new Map<string, SocketDef>();
  private current: Playing = { source: still({}), start: 0 };
  private previous: Playing | null = null;
  private transition = { start: 0, duration: 0, ease: easing.inOutSine as Ease };
  private readonly layers = new Map<string, Layer>();
  private readonly idles: Idle[] = [];

  constructor(def: RigDef, name = '') {
    super(name);
    this.def = def;
    this.bones = sortBones(def.bones);
    this.bones.forEach((b, i) => this.boneIndex.set(b.name, i));
    this.boneMats = this.bones.map(() => identity());
    for (const p of def.parts) {
      if (!this.boneIndex.has(p.bone)) throw new Error(`部品 ${p.name} の骨 ${p.bone} がない`);
      const s = new Shape(p.path, p.material, p.name);
      s.z = p.z ?? 0;
      s.visible = p.visible ?? true;
      s.interactive = p.interactive ?? false;
      this.parts.set(p.name, s);
      this.partDefs.set(p.name, p);
      this.add(s);
    }
    for (const k of def.sockets ?? []) {
      if (!this.boneIndex.has(k.bone)) throw new Error(`ソケット ${k.name} の骨 ${k.bone} がない`);
      const g = new Group(k.name);
      g.z = k.z ?? 0;
      this.sockets.set(k.name, g);
      this.socketDefs.set(k.name, k);
      this.add(g);
    }
    this.applyPose({});
  }

  /** 部品（Shape）。素材を差し替えたり、表示を切り替えたりできる。 */
  part(name: string): Shape {
    const p = this.parts.get(name);
    if (!p) throw new Error(`部品 ${name} がない`);
    return p;
  }

  partNames(): string[] {
    return [...this.parts.keys()];
  }

  /** ソケット（Group）。add で小物や写真を持たせる。 */
  socket(name: string): Group {
    const s = this.sockets.get(name);
    if (!s) throw new Error(`ソケット ${name} がない`);
    return s;
  }

  /** 土台の動きを替える。 */
  play(source: PoseSource | Pose, opts: PlayOptions = {}): this {
    const src = isSource(source) ? source : still(source);
    const at = opts.at ?? this.time;
    const blend = opts.blend ?? 0;
    this.previous = blend > 0 ? this.current : null;
    this.current = { source: src, start: at };
    this.transition = { start: at, duration: blend, ease: opts.ease ?? easing.inOutSine };
    return this;
  }

  /**
   * 名前つきの層を重ねる。null を渡すと、blend の時間で消える。
   * override の層は、書いてある骨だけを上書きする（例：片手を上げる）。
   */
  setLayer(name: string, source: PoseSource | Pose | null, opts: LayerOptions = {}): this {
    const at = opts.at ?? this.time;
    if (source === null) {
      const l = this.layers.get(name);
      if (l) {
        l.stop = at;
        l.fade = opts.blend ?? l.fade;
      }
      return this;
    }
    this.layers.set(name, {
      source: isSource(source) ? source : still(source),
      start: at,
      weight: opts.weight ?? 1,
      mode: opts.mode ?? 'override',
      fade: opts.blend ?? 0,
      ease: opts.ease ?? easing.inOutSine,
      stop: null,
    });
    return this;
  }

  /** 待機動作（呼吸、まばたき、揺れ）を足す。いつも加算で重なる。 */
  addIdle(idle: Idle): this {
    this.idles.push(idle);
    return this;
  }

  /** 時刻 t のポーズを計算する（姿には当てない）。 */
  evaluate(t: number): Pose {
    let p = this.current.source.poseAt(t - this.current.start);
    const tr = this.transition;
    if (this.previous && tr.duration > 0 && t < tr.start + tr.duration) {
      const u = Math.max(0, (t - tr.start) / tr.duration);
      const prev = this.previous.source.poseAt(t - this.previous.start);
      p = lerpPose(prev, p, tr.ease(u));
    }
    for (const l of this.layers.values()) {
      if (t < l.start) continue;
      let w = l.weight;
      if (l.fade > 0) w *= l.ease(Math.min(1, (t - l.start) / l.fade));
      if (l.stop !== null && t >= l.stop) {
        w *= l.fade > 0 ? 1 - l.ease(Math.min(1, (t - l.stop) / l.fade)) : 0;
      }
      if (w <= 0) continue;
      const lp = l.source.poseAt(t - l.start);
      p = l.mode === 'additive' ? addPose(p, lp, w) : overlayPose(p, lp, w);
    }
    this.idles.forEach((idle, i) => {
      p = addPose(p, idle(t, hash(this.worldSeed, 'idle', i)));
    });
    const boil = this.boil;
    if (boil && this.effectiveFrameRate !== null) {
      const r = rng(hash(this.worldSeed, 'boil', this.frame));
      const delta: Pose = {
        root: { x: r.signed() * boil.offset, y: r.signed() * boil.offset },
        bones: Object.fromEntries(this.bones.map((b) => [b.name, r.signed() * boil.angle])),
      };
      p = addPose(p, delta);
    }
    return p;
  }

  protected override onUpdate(t: number): void {
    this.applyPose(this.evaluate(t));
  }

  override localMatrix(): Mat {
    return (
      this.matrix ??
      compose(
        this.x,
        this.y,
        this.rotation,
        this.scaleX * this.facing,
        this.scaleY,
        this.pivotX,
        this.pivotY,
      )
    );
  }

  /** ポーズを骨と部品に当てる。 */
  applyPose(p: Pose): void {
    this.pose = p;
    const r = p.root ?? {};
    const rootM = compose(r.x ?? 0, r.y ?? 0, deg(r.angle ?? 0), 1, 1);
    this.bones.forEach((b, i) => {
      const bp = boneOf(p, b.name);
      const local = compose(
        (b.x ?? 0) + bp.x,
        (b.y ?? 0) + bp.y,
        deg((b.angle ?? 0) + bp.angle),
        bp.sx,
        bp.sy,
      );
      const pi = b.parent === undefined ? -1 : (this.boneIndex.get(b.parent) ?? -1);
      this.boneMats[i] = multiply(pi < 0 ? rootM : (this.boneMats[pi] as Mat), local);
    });
    for (const [name, s] of this.parts) {
      const d = this.partDefs.get(name) as PartDef;
      s.matrix = multiply(
        this.boneMatrix(d.bone),
        compose(d.x ?? 0, d.y ?? 0, deg(d.angle ?? 0), d.scaleX ?? 1, d.scaleY ?? 1),
      );
      s.z = p.order?.[name] ?? d.z ?? 0;
      s.visible = p.show?.[name] ?? d.visible ?? true;
    }
    for (const [name, g] of this.sockets) {
      const d = this.socketDefs.get(name) as SocketDef;
      g.matrix = multiply(
        this.boneMatrix(d.bone),
        compose(d.x ?? 0, d.y ?? 0, deg(d.angle ?? 0), 1, 1),
      );
      g.z = p.order?.[name] ?? d.z ?? 0;
    }
  }

  /** 骨の行列（リグの座標 ← 骨の座標）。 */
  boneMatrix(name: string): Mat {
    const i = this.boneIndex.get(name);
    if (i === undefined) throw new Error(`骨 ${name} がない`);
    return this.boneMats[i] as Mat;
  }

  /** 骨の関節の位置（世界＝設計空間）。update のあとで正しい。 */
  jointWorld(name: string): [number, number] {
    const [x, y] = apply(this.boneMatrix(name), 0, 0);
    return apply(this.world, x, y);
  }

  /** デバッグ表示用：関節（世界座標）と、親の関節への線。 */
  debugJoints(): {
    name: string;
    x: number;
    y: number;
    px?: number;
    py?: number;
    tip?: [number, number];
  }[] {
    return this.bones.map((b) => {
      const [x, y] = this.jointWorld(b.name);
      const out: {
        name: string;
        x: number;
        y: number;
        px?: number;
        py?: number;
        tip?: [number, number];
      } = {
        name: b.name,
        x,
        y,
      };
      if (b.parent !== undefined) {
        const [px, py] = this.jointWorld(b.parent);
        out.px = px;
        out.py = py;
      }
      if (b.length) {
        const [tx, ty] = apply(this.boneMatrix(b.name), 0, b.length);
        out.tip = apply(this.world, tx, ty);
      }
      return out;
    });
  }
}

function isSource(s: PoseSource | Pose): s is PoseSource {
  return typeof (s as PoseSource).poseAt === 'function';
}

/** 親が先に来るように並べる。 */
function sortBones(bones: readonly BoneDef[]): BoneDef[] {
  const byName = new Map(bones.map((b) => [b.name, b]));
  const out: BoneDef[] = [];
  const seen = new Set<string>();
  const visit = (b: BoneDef, stack: Set<string>) => {
    if (seen.has(b.name)) return;
    if (stack.has(b.name)) throw new Error(`骨が輪になっている: ${b.name}`);
    stack.add(b.name);
    if (b.parent !== undefined) {
      const p = byName.get(b.parent);
      if (!p) throw new Error(`骨 ${b.name} の親 ${b.parent} がない`);
      visit(p, stack);
    }
    seen.add(b.name);
    out.push(b);
  };
  for (const b of bones) visit(b, new Set());
  return out;
}

// ---------------------------------------------------------------------------
// 標準の待機動作

/** 呼吸：骨を縦にわずかに伸び縮みさせる。 */
export function breathe(o: { bone?: string; amount?: number; period?: number } = {}): Idle {
  const bone = o.bone ?? 'torso';
  const amount = o.amount ?? 0.018;
  const period = o.period ?? 3600;
  return (t, seed) => {
    const phase = (seed % 1000) / 1000;
    const s = Math.sin((t / period + phase) * Math.PI * 2);
    return { bones: { [bone]: { sy: 1 + amount * s, sx: 1 - amount * 0.4 * s } } };
  };
}

/** 揺れ：骨をわずかに傾ける。 */
export function sway(o: { bone?: string; amount?: number; period?: number } = {}): Idle {
  const bone = o.bone ?? 'torso';
  const amount = o.amount ?? 1.2;
  const period = o.period ?? 5200;
  return (t, seed) => {
    const phase = ((seed >>> 10) % 1000) / 1000;
    return { bones: { [bone]: amount * Math.sin((t / period + phase) * Math.PI * 2) } };
  };
}

/**
 * まばたき：ときどき目の骨を縦につぶす（closed を渡すと、つぶす代わりに部品の表示を差し替える）。
 * いつまばたくかは seed と時刻だけで決まる。
 */
export function blink(
  o: {
    bones?: readonly string[];
    /** 平均の間隔（ms） */
    interval?: number;
    duration?: number;
    /** 表示を差し替える場合：{ 開いた目の部品: 閉じた目の部品 } */
    swap?: Record<string, string>;
  } = {},
): Idle {
  const bones = o.bones ?? ['eyeL', 'eyeR'];
  const slot = o.interval ?? 3400;
  const dur = o.duration ?? 140;
  return (t, seed) => {
    const k = Math.floor(t / slot);
    const start = k * slot + (hash(seed, k) / 4294967296) * (slot - dur);
    const u = (t - start) / dur;
    if (u < 0 || u > 1) return {};
    if (o.swap) {
      const show: Record<string, boolean> = {};
      for (const [open, closed] of Object.entries(o.swap)) {
        show[open] = false;
        show[closed] = true;
      }
      return { show };
    }
    const squash = 1 - 0.88 * Math.sin(u * Math.PI);
    return { bones: Object.fromEntries(bones.map((b) => [b, { sy: squash }])) };
  };
}
