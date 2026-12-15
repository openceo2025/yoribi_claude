// シーングラフ。
//
// Scene ─ Plane（層）─ Node（Group / Shape / Sprite / Rig / PhotoItem …）
//
// ここには Canvas の呼び出しはない。描くのは render/ の描画器。
// Node は「時刻 t でどういう姿か」を update で決め、描画器はそれを読むだけ。

import { frameIndex, quantize, type FrameRate } from './anim.ts';
import { apply, compose, identity, invert, multiply, type Mat, type Rect } from './math.ts';
import { pathBounds, pathContains, type PaperPath } from './path.ts';
import { hash } from './random.ts';
import type { LightField } from './light.ts';
import type { DrawState, Material } from './material.ts';

let nextId = 1;

export type Animation = (node: Node, t: number) => void;

export class Node {
  readonly id = nextId++;
  name: string;
  parent: Node | null = null;
  readonly children: Node[] = [];

  // --- 姿（ローカル） ---
  x = 0;
  y = 0;
  /** ラジアン */
  rotation = 0;
  scaleX = 1;
  scaleY = 1;
  /** 回転・拡縮の中心（ローカル座標） */
  pivotX = 0;
  pivotY = 0;
  opacity = 1;
  visible = true;
  /** 兄弟の中での重ね順。大きいほど手前。同じなら足した順。 */
  z = 0;
  /**
   * これが設定されていれば、x/y/rotation/scale/pivot の代わりにこの行列を使う。
   * リグが部品を骨に付けるときに使う。
   */
  matrix: Mat | null = null;

  // --- 時間 ---
  /** コマ打ちの指定。undefined なら親から受け継ぐ。null はなめらか。数値は fps。 */
  frameRate: FrameRate | undefined = undefined;
  /** この部分木の時刻をずらす（ms）。同じ動きの人物を少しずつずらすときに使う。 */
  timeOffset = 0;
  /** 毎フレーム、時刻から姿を決める関数。 */
  readonly animations: Animation[] = [];

  // --- 描き方 ---
  /** 合成モード（globalCompositeOperation）。部分木全体にかかる。 */
  blend: GlobalCompositeOperation | undefined = undefined;
  /**
   * true なら部分木をいったん別の画面（オフスクリーン）に描いてから、opacity と blend で重ねる。
   * 重なった部品ごとに透けずに、ひとまとまりとして半透明にしたいときに使う。
   */
  isolate = false;
  /**
   * true なら部分木を一度だけ画像に「焼き」、次のフレームからはその画像を置く（動かない大きな紙に）。
   * 中の姿・形・素材・画像が変わったら自動で焼き直す。素材が node.data などを読んで絵を変えたときは
   * invalidate() を呼ぶ。中で時刻・コマ番号・光が読まれたら、一度だけ警告する（README §17）。
   * 置くときは isolate と同じく、部分木をひとまとまりとして opacity と blend で重ねる。
   */
  cache = false;
  /**
   * cache と一緒に使う。中身がコマ打ち（frameRate）で変わる部分木（待機動作のあるリグ、揺れる葉の束）に。
   * 変わったら落ち着くのを待たずにすぐ焼き直し、次のコマまでその画像を置く。
   * 焼く枚数の上限は別枠（cacheLimits.steppedBakesPerFrame）。なめらかに動き続けるものには使わない。
   */
  cacheStepped = false;
  /** @internal invalidate() のたびに増える（焼いた画像の作り直しの合図） */
  revision = 0;
  /** pick の対象になるか。 */
  interactive = false;
  /** 乱数の seed を固定したいとき。省略時は親の seed と名前（なければ順番）から決まる。 */
  seed: number | undefined = undefined;
  /** 用途自由の付箋。 */
  data: Record<string, unknown> = {};

  // --- update が書き込む（読むだけ） ---
  world: Mat = identity();
  worldOpacity = 1;
  /** この Node の時刻（コマ打ちなら切り下げ後） */
  time = 0;
  /** コマ番号（コマ打ちの「1 コマごとの揺らぎ」の seed に） */
  frame = 0;
  effectiveFrameRate: FrameRate = null;
  worldSeed = 0;

  constructor(name = '') {
    this.name = name;
  }

  add<T extends Node>(child: T, ...more: Node[]): T {
    for (const c of [child, ...more]) {
      c.parent?.remove(c);
      c.parent = this;
      this.children.push(c);
    }
    return child;
  }

  remove(child: Node): void {
    const i = this.children.indexOf(child);
    if (i >= 0) this.children.splice(i, 1);
    child.parent = null;
  }

  /** 姿をまとめて設定する。 */
  set(props: Partial<NodeProps>): this {
    Object.assign(this, props);
    return this;
  }

  /** 時刻の関数を足す。戻り値を呼ぶと外れる。 */
  animate(fn: Animation): () => void {
    this.animations.push(fn);
    return () => {
      const i = this.animations.indexOf(fn);
      if (i >= 0) this.animations.splice(i, 1);
    };
  }

  /** 絵が変わったことを知らせる。この Node を含む焼いた部分木（cache）は、次に描くとき焼き直す。 */
  invalidate(): void {
    this.revision++;
  }

  find(name: string): Node | undefined {
    if (this.name === name) return this;
    for (const c of this.children) {
      const f = c.find(name);
      if (f) return f;
    }
    return undefined;
  }

  localMatrix(): Mat {
    return (
      this.matrix ??
      compose(this.x, this.y, this.rotation, this.scaleX, this.scaleY, this.pivotX, this.pivotY)
    );
  }

  /** 世界（設計空間）の点を、この Node のローカル座標へ。 */
  toLocal(x: number, y: number): [number, number] {
    return apply(invert(this.world), x, y);
  }

  toWorld(x: number, y: number): [number, number] {
    return apply(this.world, x, y);
  }

  /** update の中で、アニメーションのあとに呼ばれる。サブクラスが姿を決める場所。 */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onUpdate(_t: number): void {}

  /** ローカル座標での、自分自身（子を除く）の外接矩形。描くものがなければ null。 */
  localBounds(): Rect | null {
    return null;
  }

  /** ローカル座標の点が自分自身（子を除く）に当たるか。 */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  hitTest(_x: number, _y: number): boolean {
    return false;
  }

  /**
   * 自分を描く（Shape / Sprite 以外の独自の Node が実装する）。
   * ctx はすでにこの Node のローカル座標になっている。
   */
  drawSelf?(ctx: CanvasRenderingContext2D, state: DrawState): void;

  /** 子を重ね順（z、同じなら足した順）に並べたもの。 */
  sortedChildren(): Node[] {
    const c = this.children;
    for (let i = 1; i < c.length; i++) {
      if ((c[i - 1] as Node).z > (c[i] as Node).z) {
        return c
          .map((n, i) => [n, i] as const)
          .sort((a, b) => a[0].z - b[0].z || a[1] - b[1])
          .map((p) => p[0]);
      }
    }
    return c;
  }

  /** @internal 時刻 tRaw での姿を決め、子へ伝える。 */
  _update(
    tRaw: number,
    parentWorld: Readonly<Mat>,
    parentOpacity: number,
    inheritedRate: FrameRate,
    parentSeed: number,
    index: number,
  ): void {
    const rate = this.frameRate === undefined ? inheritedRate : this.frameRate;
    const tr = tRaw + this.timeOffset;
    const t = quantize(tr, rate);
    this.effectiveFrameRate = rate;
    this.time = t;
    this.frame = frameIndex(tr, rate);
    this.worldSeed = this.seed ?? hash(parentSeed, this.name === '' ? index : this.name);
    for (const a of this.animations) a(this, t);
    this.onUpdate(t);
    this.world = multiply(parentWorld, this.localMatrix());
    this.worldOpacity = parentOpacity * this.opacity;
    const children = this.children;
    for (let i = 0; i < children.length; i++) {
      (children[i] as Node)._update(tr, this.world, this.worldOpacity, rate, this.worldSeed, i);
    }
  }
}

export interface NodeProps {
  name: string;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  pivotX: number;
  pivotY: number;
  opacity: number;
  visible: boolean;
  z: number;
  frameRate: FrameRate | undefined;
  timeOffset: number;
  blend: GlobalCompositeOperation | undefined;
  isolate: boolean;
  cache: boolean;
  interactive: boolean;
  seed: number | undefined;
}

/** 子をまとめるだけの Node。 */
export class Group extends Node {}

/** 紙の形（PaperPath）を素材（Material）で描く。 */
export class Shape extends Node {
  path: PaperPath;
  material: Material;

  constructor(path: PaperPath, material: Material, name = '') {
    super(name);
    this.path = path;
    this.material = material;
  }

  override localBounds(): Rect {
    const b = pathBounds(this.path);
    const pad = this.material.pad ?? 0;
    return { x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 };
  }

  override hitTest(x: number, y: number): boolean {
    return pathContains(this.path, x, y);
  }
}

/** 画像。原点は (anchorX, anchorY)（0..1、既定は中央）。 */
export class Sprite extends Node {
  image: CanvasImageSource | null;
  width: number;
  height: number;
  anchorX = 0.5;
  anchorY = 0.5;

  constructor(image: CanvasImageSource | null, width: number, height: number, name = '') {
    super(name);
    this.image = image;
    this.width = width;
    this.height = height;
  }

  override localBounds(): Rect {
    return {
      x: -this.anchorX * this.width,
      y: -this.anchorY * this.height,
      width: this.width,
      height: this.height,
    };
  }

  override hitTest(x: number, y: number): boolean {
    const b = this.localBounds();
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  }
}

export interface PlaneOptions {
  /** 奥行き。0 が最も遠く、1 が最も手前。カメラ（WP-02）がずれの量に使う。 */
  depth?: number;
  /** 同じ depth の中での重ね順 */
  order?: number;
  /** めくりをまたいで残す層の鍵（WP-02 が使う。いまは属性だけ） */
  persist?: string | null;
}

/** 層。Scene の直下に置く。 */
export class Plane extends Node {
  depth: number;
  order: number;
  persist: string | null;

  constructor(name = '', opts: PlaneOptions = {}) {
    super(name);
    this.depth = opts.depth ?? 0.5;
    this.order = opts.order ?? 0;
    this.persist = opts.persist ?? null;
  }
}

export interface UpdateOptions {
  frameRate?: FrameRate;
  seed?: number;
}

/** 層の集まり。描く順は depth の小さい順、同じなら order の小さい順。 */
export class Scene {
  readonly planes: Plane[] = [];
  /** 光（夜）。置くと素材が state.light() で光の情報を読める */
  lights: LightField | null = null;
  /** 最後に update した時刻 */
  time = 0;

  add(plane: Plane): Plane {
    this.planes.push(plane);
    return plane;
  }

  plane(name: string): Plane | undefined {
    return this.planes.find((p) => p.name === name);
  }

  sortedPlanes(): Plane[] {
    return this.planes
      .map((p, i) => [p, i] as const)
      .sort((a, b) => a[0].depth - b[0].depth || a[0].order - b[0].order || a[1] - b[1])
      .map((p) => p[0]);
  }

  remove(plane: Plane): void {
    const i = this.planes.indexOf(plane);
    if (i >= 0) this.planes.splice(i, 1);
  }

  /** 時刻 t（ms）での姿を決める。描く前に必ず呼ぶ。 */
  update(t: number, opts: UpdateOptions = {}): void {
    this.time = t;
    this.lights?.invalidate();
    const root = identity();
    const seed = opts.seed ?? 0;
    this.planes.forEach((p, i) => p._update(t, root, 1, opts.frameRate ?? null, seed, i));
  }
}

/**
 * 足もとの y で前後を並べ替える入れ物（夜の島）。y が大きい（画面の下＝手前）ほど手前に描く。
 * 子の data.sortOffset（数）で並べる位置をずらせる（火の上の煙を後ろに回す、など）。
 * y が同じなら z、それも同じなら足した順。
 */
export class YSortGroup extends Group {
  override sortedChildren(): Node[] {
    const key = (n: Node) => n.y + ((n.data['sortOffset'] as number | undefined) ?? 0);
    return this.children
      .map((n, i) => [n, i] as const)
      .sort((a, b) => key(a[0]) - key(b[0]) || a[0].z - b[0].z || a[1] - b[1])
      .map((p) => p[0]);
  }
}
