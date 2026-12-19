// Canvas 2D の描画器。
//
// シーングラフ（node.ts）は Canvas を知らない。ここだけが Canvas 2D を呼ぶ。
// 別の描画の裏側（WebGL など）に替えるときは、この描画器と素材を別に用意する。

import { applyVector, invert, multiply, scaleOf, apply, type Mat, type Rect } from '../math.ts';
import type { CanvasLike, DrawState } from '../material.ts';
import { Node, Shape, Sprite, type Scene } from '../node.ts';
import type { PaperPath } from '../path.ts';
import { hash, rng } from '../random.ts';
import { Rig } from '../rig.ts';
import { Darkness } from '../light.ts';

export interface DebugFlags {
  /** リグの関節と骨 */
  joints?: boolean;
  /** 回転の中心 */
  pivots?: boolean;
  /** 境界（外接矩形） */
  bounds?: boolean;
  /** 層の番号 */
  planes?: boolean;
}

export interface RenderView {
  /** デバイス画素 ← 設計空間 */
  matrix: Readonly<Mat>;
  /** ステージを描く範囲（デバイス画素）。外は paper で塗る */
  clip: Rect;
  /** ステージの外の色 */
  paper: string;
  /** ステージの中の地の色（層の後ろ） */
  background: string;
}

const path2dCache = new WeakMap<PaperPath, Path2D>();

export function toPath2D(path: PaperPath): Path2D {
  let p = path2dCache.get(path);
  if (p) return p;
  p = new Path2D();
  for (const c of path.contours) {
    if (c.length < 4) continue;
    p.moveTo(c[0] ?? 0, c[1] ?? 0);
    for (let i = 2; i < c.length; i += 2) p.lineTo(c[i] ?? 0, c[i + 1] ?? 0);
    p.closePath();
  }
  path2dCache.set(path, p);
  return p;
}

function makeCanvas(width: number, height: number): CanvasLike {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

const PLANE_COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6'];

/** 焼いた画像（node.cache）の大きさの上限。越えるときは焼かずに、いままでどおり描く。 */
export interface CacheLimits {
  /** 1 枚の 1 辺の上限（デバイス画素） */
  maxSide: number;
  /** 全部の焼いた画像の画素数の合計の上限 */
  maxPixels: number;
  /** 何フレーム使われなかったら捨てるか */
  keepFrames: number;
  /**
   * 1 フレームに焼く枚数の上限。越えた分は、そのフレームはふつうに描いて（端数合わせなら今の画像を置いて）
   * 次のフレームで焼く。焼く重さが 1 フレームに集まらないように
   */
  bakesPerFrame: number;
  /**
   * 焼く範囲：見えている範囲を、その大きさのこの割合だけ上下左右に広げた所までを焼く
   * （広い世界を全部は焼かない。カメラがそこを出たら焼き直す）
   */
  margin: number;
  /** cacheStepped の部分木を 1 フレームに焼く枚数の上限（コマが変わったキャラを、そのフレームのうちに焼く） */
  steppedBakesPerFrame: number;
}

export const DEFAULT_CACHE_LIMITS: CacheLimits = {
  maxSide: 4096,
  maxPixels: 24_000_000,
  keepFrames: 90,
  margin: 0.5,
  bakesPerFrame: 1,
  steppedBakesPerFrame: 8,
};

/** 直前のフレームの数（計測と確認用）。 */
export interface RenderStats {
  /** 描いた Node（Shape / Sprite / 自作の drawSelf） */
  drawn: number;
  /** 見えている範囲の外なので描かなかった Node */
  culled: number;
  /** 焼いた画像を置いた回数 */
  cacheHits: number;
  /** 焼いた（焼き直した）回数 */
  bakes: number;
  /** 焼いたわけ：初めて／中身が変わって落ち着いた／焼いた範囲の外が要る／止まって画素の端数を合わせる */
  bakeFirst: number;
  bakeContent: number;
  bakeRegion: number;
  bakeSettle: number;
  /** 大きすぎるなどで、焼かずに描いた回数 */
  cacheSkips: number;
  /** いま持っている焼いた画像の画素数の合計 */
  cachePixels: number;
}

interface Region {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface CacheEntry {
  canvas: CanvasLike | null;
  /** 画像のうち使っている大きさ（cacheStepped では、画像を一回り大きく作って使い回す） */
  w: number;
  h: number;
  pixels: number;
  /** 焼いたときのデバイス行列の線形部分と、画面の大きさ */
  lin: [number, number, number, number];
  dw: number;
  dh: number;
  /** 焼いたときの平行移動 */
  ex: number;
  ey: number;
  /** 画像の左上（焼いたときのデバイス座標、整数） */
  ox: number;
  oy: number;
  /** 焼いた範囲（平行移動からの相対、デバイス画素） */
  region: Region;
  sigNums: number[];
  sigObjs: unknown[];
  /** 前のフレームに見た鍵（変わり続けているかを見る） */
  prevNums: number[];
  prevObjs: unknown[];
  prevLin: number[];
  lastUsed: number;
  /** 直前のフレームの平行移動（止まったかを見る） */
  px: number;
  /** 位置が変わらずに続いたフレーム数（止まったかどうか） */
  still: number;
  py: number;
  /** 中身が変わり続けたフレーム数（警告用） */
  churn: number;
  /** 見た目の鍵が前のフレームと同じだったフレームが何回続いたか */
  steadyFrames: number;
}

const EMPTY: Region = { x0: 0, y0: 0, x1: 0, y1: 0 };

/**
 * 中身が変わったあと、何フレーム変わらなければ焼き直すか。変わり続けている間（めくりの間の色の補間、
 * ばねの終わりの小さな揺れ）は焼かずに描き、落ち着いてから一度だけ焼く。
 */
const STEADY_FRAMES = 2;
const SETTLE_FRAMES = 8;

const emptyStats = (): RenderStats => ({
  drawn: 0,
  culled: 0,
  cacheHits: 0,
  bakes: 0,
  bakeFirst: 0,
  bakeContent: 0,
  bakeRegion: 0,
  bakeSettle: 0,
  cacheSkips: 0,
  cachePixels: 0,
});

export class Canvas2DRenderer {
  readonly ctx: CanvasRenderingContext2D;
  /** 焼いた画像の上限（変えてよい） */
  cacheLimits: CacheLimits = { ...DEFAULT_CACHE_LIMITS };
  /** 直前のフレームの数 */
  stats: RenderStats = emptyStats();
  /** 見えていない Node を描かない（既定 true）。比べるときだけ切る */
  culling = true;
  /** node.cache を使う（既定 true）。false なら焼かずに毎フレーム描く（比べるときに） */
  caching = true;
  private readonly scratches = new Map<string, CanvasLike>();
  private readonly memos = new Map<string, unknown>();
  private layers: CanvasLike[] = [];
  private base: Mat = [1, 0, 0, 1, 0, 0];
  private scene: Scene | null = null;
  private cull: Rect = { x: 0, y: 0, width: 0, height: 0 };
  private readonly caches = new Map<Node, CacheEntry>();
  private cachePixels = 0;
  private frameNo = 0;
  /** いま焼いている Node（焼いている間だけ） */
  private baking: Node | null = null;
  private readonly warned = new Set<string>();
  /** このフレームにあと何枚焼いてよいか */
  private bakeBudget = 1;
  private steppedBudget = 8;

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  get width() {
    return this.ctx.canvas.width;
  }
  get height() {
    return this.ctx.canvas.height;
  }

  /** scene.update のあとに呼ぶ。 */
  render(scene: Scene, view: RenderView, debug?: DebugFlags): void {
    const ctx = this.ctx;
    this.base = [...view.matrix] as Mat;
    this.scene = scene;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = view.paper;
    ctx.fillRect(0, 0, this.width, this.height);
    const c = view.clip;
    ctx.beginPath();
    ctx.rect(c.x, c.y, c.width, c.height);
    ctx.clip();
    ctx.fillStyle = view.background;
    ctx.fillRect(c.x, c.y, c.width, c.height);
    this.frameNo++;
    this.cull = { ...c };
    this.stats = emptyStats();
    this.bakeBudget = this.cacheLimits.bakesPerFrame;
    this.steppedBudget = this.cacheLimits.steppedBakesPerFrame;
    for (const p of scene.sortedPlanes()) this.renderNode(p, ctx, 1, undefined, 0);
    this.evictCaches();
    this.stats.cachePixels = this.cachePixels;
    if (debug && (debug.bounds || debug.joints || debug.pivots || debug.planes)) {
      this.drawDebug(scene, debug);
    }
    ctx.restore();
  }

  private renderNode(
    node: Node,
    ctx: CanvasRenderingContext2D,
    alpha: number,
    blend: GlobalCompositeOperation | undefined,
    depth: number,
  ): void {
    if (!node.visible || node.opacity <= 0) return;
    const a = alpha * node.opacity;
    const mode = node.blend ?? blend;
    if (node.cache && this.caching && this.baking === null && this.drawCached(node, ctx, a, mode))
      return;
    if (node.isolate) {
      const layer = this.layer(depth);
      const lctx = layer.getContext('2d') as CanvasRenderingContext2D;
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalAlpha = 1;
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, layer.width, layer.height);
      this.drawSelf(node, lctx, 1, undefined);
      for (const c of node.sortedChildren()) this.renderNode(c, lctx, 1, undefined, depth + 1);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = a;
      ctx.globalCompositeOperation = mode ?? 'source-over';
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
      return;
    }
    this.drawSelf(node, ctx, a, mode);
    for (const c of node.sortedChildren()) this.renderNode(c, ctx, a, mode, depth);
  }

  private drawSelf(
    node: Node,
    ctx: CanvasRenderingContext2D,
    alpha: number,
    mode: GlobalCompositeOperation | undefined,
  ): void {
    const isShape = node instanceof Shape;
    const isSprite = node instanceof Sprite;
    if (!isShape && !isSprite && !node.drawSelf) return;
    const m = multiply(this.base, node.world);
    if (this.culling) {
      // 見えている範囲（焼いているときは焼く画像の範囲）の外なら描かない
      const lb = node.localBounds();
      if (lb && !overlaps(aabb(m, lb), this.cull)) {
        this.stats.culled++;
        return;
      }
    }
    this.stats.drawn++;
    ctx.save();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = mode ?? 'source-over';
    const state = this.state(node, m);
    if (isShape) {
      node.material.draw(ctx, node.path, state);
    } else if (isSprite) {
      if (node.image) {
        const b = node.localBounds();
        ctx.drawImage(node.image, b.x, b.y, b.width, b.height);
      }
    } else {
      node.drawSelf?.(ctx, state);
    }
    ctx.restore();
  }

  private state(node: Node, m: Mat): DrawState {
    const scratches = this.scratches;
    const memos = this.memos;
    const width = this.width;
    const height = this.height;
    const lights = this.scene?.lights ?? null;
    const sceneTime = this.scene?.time ?? 0;
    const owner = this.baking;
    const warn = (what: string) => {
      if (owner) this.warnOnce(owner, what, `中で${what}が読まれた（最初は "${pathName(node)}"）`);
    };
    let inv: Mat | null = null;
    return {
      node,
      get time() {
        warn('時刻');
        return node.time;
      },
      get frame() {
        warn('コマ番号');
        return node.frame;
      },
      seed: node.worldSeed,
      pixelScale: scaleOf(m),
      deviceMatrix: m,
      deviceWidth: this.width,
      deviceHeight: this.height,
      worldVectorToLocal(dx, dy) {
        inv ??= invert(node.world);
        return applyVector(inv, dx, dy);
      },
      path2d: toPath2D,
      rand: (salt = 0) => rng(hash(node.worldSeed, salt)),
      createCanvas: makeCanvas,
      scratch(key) {
        let c = scratches.get(key);
        if (!c || c.width !== width || c.height !== height) {
          c = makeCanvas(width, height);
          scratches.set(key, c);
        }
        return c;
      },
      light() {
        warn('光');
        if (!lights) return null;
        const [x, y] = apply(node.world, 0, 0);
        return lights.sample(x, y, sceneTime);
      },
      memo<T>(key: string, make: () => T): T {
        if (!memos.has(key)) memos.set(key, make());
        return memos.get(key) as T;
      },
    };
  }

  // -------------------------------------------------------------------------
  // 焼く（node.cache）

  /** 焼いた画像を置く。焼けない（大きすぎる、境界が分からない）ときは false（ふつうに描く）。 */
  private drawCached(
    node: Node,
    ctx: CanvasRenderingContext2D,
    alpha: number,
    mode: GlobalCompositeOperation | undefined,
  ): boolean {
    const m = multiply(this.base, node.world);
    const lin: [number, number, number, number] = [m[0], m[1], m[2], m[3]];
    const ex = m[4];
    const ey = m[5];
    const bounds = this.subtreeBounds(node, m);
    if (bounds === null) {
      this.warnOnce(
        node,
        'bounds',
        '境界の分からない Node（localBounds が null で自分を描くもの）があるので、焼かずに描いている',
        false,
      );
      this.stats.cacheSkips++;
      return false;
    }
    // いま要る範囲（平行移動からの相対）
    const c = this.cull;
    const need = intersect(bounds, {
      x0: c.x - ex,
      y0: c.y - ey,
      x1: c.x + c.width - ex,
      y1: c.y + c.height - ey,
    });
    if (need === null) {
      // 全部が見えている範囲の外
      this.stats.culled++;
      return true;
    }
    const [nums, objs] = signature(node);
    const stepped = node.cacheStepped;
    const budget = () => (stepped ? this.steppedBudget : this.bakeBudget);
    let e = this.caches.get(node);
    if (e) {
      const sameSize = e.dw === this.width && e.dh === this.height && sameNums(e.lin, lin);
      const sameContent = sameNums(e.sigNums, nums) && sameObjs(e.sigObjs, objs);
      // 前のフレームから変わっていないか（変わり続けている間は焼かずに描く。焼いてもすぐ無駄になるので）
      const same =
        sameNums(e.prevNums, nums) && sameObjs(e.prevObjs, objs) && sameNums(e.prevLin, lin);
      e.steadyFrames = same ? e.steadyFrames + 1 : 0;
      // コマ打ちの部分木は、変わったらすぐ焼く（次のコマまで同じ絵なので）
      const steady = stepped || e.steadyFrames >= STEADY_FRAMES;
      e.prevNums = nums;
      e.prevObjs = objs;
      e.prevLin = lin;
      e.lastUsed = this.frameNo;
      const prevX = e.px;
      const prevY = e.py;
      e.still = prevX === ex && prevY === ey ? e.still + 1 : 0;
      e.px = ex;
      e.py = ey;
      if (!(sameSize && sameContent)) {
        if (!steady) {
          e.churn++;
          if (e.churn === 120) {
            this.warnOnce(
              node,
              'churn',
              '中身が 120 フレーム続けて変わっていて、焼かずに描いている（cache の効き目がない）。cache を外すか、動く部分を分ける',
              false,
            );
          }
          this.stats.cacheSkips++;
          return false;
        }
        if (budget() <= 0) {
          // このフレームはもう焼かない（次のフレームで焼く）。今は描く
          this.stats.cacheSkips++;
          return false;
        }
        this.stats.bakeContent++;
        e = this.bake(node, m, bounds, nums, objs, e);
      } else if (e.canvas === null) {
        // 前に大きすぎて焼けなかった。同じ条件なら試さない
        this.stats.cacheSkips++;
        return false;
      } else {
        e.churn = 0;
        // 焼いた範囲の外が要る（カメラが動いた）、または止まったのに画素の端数が焼いたときと違う → 焼き直す
        // 止まってしばらく（SETTLE_FRAMES）経ってから。カメラの減速中に何度も焼き直さない
        const stopped = e.still >= SETTLE_FRAMES;
        const offFrac =
          Math.abs(frac(ex) - frac(e.ex)) > 1e-3 || Math.abs(frac(ey) - frac(e.ey)) > 1e-3;
        const outside = !contains(e.region, need);
        if (outside && budget() <= 0) {
          this.stats.cacheSkips++;
          return false;
        }
        // 端数合わせは急がない（焼き枠が残っていなければ、今の画像を丸めて置く）
        const settle = !outside && stopped && offFrac && budget() > 0;
        if (outside || settle) {
          if (outside) this.stats.bakeRegion++;
          else this.stats.bakeSettle++;
          e = this.bake(node, m, bounds, nums, objs, e);
        }
      }
    } else {
      if (budget() <= 0) {
        this.stats.cacheSkips++;
        return false;
      }
      this.stats.bakeFirst++;
      e = this.bake(node, m, bounds, nums, objs, undefined);
    }
    if (!e.canvas) {
      this.stats.cacheSkips++;
      return false;
    }
    e.lastUsed = this.frameNo;
    e.px = ex;
    e.py = ey;
    this.stats.cacheHits++;
    const dx = Math.round(ex - e.ex);
    const dy = Math.round(ey - e.ey);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = mode ?? 'source-over';
    const img = e.canvas as CanvasImageSource & { width: number; height: number };
    if (img.width === e.w && img.height === e.h) ctx.drawImage(img, e.ox + dx, e.oy + dy);
    else ctx.drawImage(img, 0, 0, e.w, e.h, e.ox + dx, e.oy + dy, e.w, e.h);
    ctx.restore();
    return true;
  }

  private bake(
    node: Node,
    m: Mat,
    bounds: Region,
    nums: number[],
    objs: unknown[],
    old: CacheEntry | undefined,
    full = false,
  ): CacheEntry {
    const lim = this.cacheLimits;
    const c = this.cull;
    const ex = m[4];
    const ey = m[5];
    const mx = c.width * lim.margin;
    const my = c.height * lim.margin;
    const fits =
      bounds.x1 - bounds.x0 + 2 <= lim.maxSide && bounds.y1 - bounds.y0 + 2 <= lim.maxSide;
    const region =
      full && fits
        ? bounds
        : (intersect(bounds, {
            x0: c.x - mx - ex,
            y0: c.y - my - ey,
            x1: c.x + c.width + mx - ex,
            y1: c.y + c.height + my - ey,
          }) ?? EMPTY);
    const ox = Math.floor(ex + region.x0) - 1;
    const oy = Math.floor(ey + region.y0) - 1;
    const w = Math.ceil(ex + region.x1) + 1 - ox;
    const h = Math.ceil(ey + region.y1) + 1 - oy;
    // 古い画像の分を返してから、上限を確かめる
    if (old) this.cachePixels -= old.pixels;
    let canvas: CanvasLike | null = null;
    if (w <= lim.maxSide && h <= lim.maxSide && w > 0 && h > 0) {
      if (this.cachePixels + w * h > lim.maxPixels) this.evictCaches(w * h);
      if (this.cachePixels + w * h <= lim.maxPixels) {
        // コマごとに焼くもの（人）は、姿勢で大きさが少しずつ変わる。毎回作り直さないよう、
        // 一回り大きく（32 画素刻み）作り、収まるうちは同じ画像を使い回す
        const slack = node.cacheStepped;
        const oc = old?.canvas;
        const reuse = slack
          ? !!oc && oc.width >= w && oc.height >= h && oc.width * oc.height <= w * h * 2.5 + 8192
          : !!oc && oc.width === w && oc.height === h;
        const up = (v: number) => Math.min(lim.maxSide, Math.ceil(v / 32) * 32);
        // 実寸が収まっても、余白込みの画像は予算を超えることがある。
        const available = lim.maxPixels - this.cachePixels;
        if (reuse && oc && oc.width * oc.height <= available) canvas = oc;
        else if (slack && up(w) * up(h) <= available) canvas = makeCanvas(up(w), up(h));
        else canvas = makeCanvas(w, h);
      }
    }
    if (canvas === null && old?.canvas === null) {
      // 何度も同じ警告を出さない
    } else if (canvas === null) {
      this.warnOnce(node, 'size', `大きすぎるので焼かずに描いている（${w}×${h} 画素）`, false);
    }
    const entry: CacheEntry = {
      canvas,
      w,
      h,
      pixels: canvas ? canvas.width * canvas.height : 0,
      lin: [m[0], m[1], m[2], m[3]],
      dw: this.width,
      dh: this.height,
      ex,
      ey,
      ox,
      oy,
      region: {
        x0: ox - ex,
        y0: oy - ey,
        x1: ox + w - ex,
        y1: oy + h - ey,
      },
      sigNums: nums,
      sigObjs: objs,
      prevNums: nums,
      prevObjs: objs,
      prevLin: [m[0], m[1], m[2], m[3]],
      lastUsed: this.frameNo,
      px: ex,
      still: 0,
      py: ey,
      churn: 0,
      steadyFrames: 0,
    };
    this.caches.set(node, entry);
    if (!canvas) return entry;
    this.cachePixels += entry.pixels;
    this.stats.bakes++;
    if (node.cacheStepped) this.steppedBudget--;
    else this.bakeBudget--;
    if (!node.cacheStepped) this.checkDynamic(node);
    const g = canvas.getContext('2d') as CanvasRenderingContext2D;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    // 部分木の Node の行列 = T · world(node)⁻¹ · world(子)。T は焼く画像の中での node の行列
    const T: Mat = [m[0], m[1], m[2], m[3], ex - ox, ey - oy];
    const prevBase = this.base;
    const prevCull = this.cull;
    this.base = multiply(T, invert(node.world));
    this.cull = { x: 0, y: 0, width: w, height: h };
    this.baking = node;
    try {
      this.drawSelf(node, g, 1, undefined);
      for (const ch of node.sortedChildren()) this.renderNode(ch, g, 1, undefined, 1);
    } finally {
      this.baking = null;
      this.base = prevBase;
      this.cull = prevCull;
    }
    return entry;
  }

  /** 焼いた部分木の中の、動くもの（待機動作・リグ・光の覆い）に警告する。 */
  private checkDynamic(root: Node): void {
    const visit = (n: Node) => {
      // 根の動きは、焼いた画像ごと動かすだけなので構わない（平行移動なら焼き直さない）
      if (n !== root && n.animations.length > 0) {
        this.warnOnce(
          root,
          'animate',
          `中に動き（animate）を持つ Node がある（最初は "${pathName(n)}"）。姿が変わるたびに焼き直しになり、変わり続ける間は焼かずに描くので、焼く効き目がない`,
          false,
        );
      } else if (n instanceof Rig) {
        this.warnOnce(
          root,
          'rig',
          `中にリグがある（最初は "${pathName(n)}"）。待機動作で姿が変わり続けるので、焼く効き目がない`,
          false,
        );
      } else if (n instanceof Darkness) {
        this.warnOnce(root, 'darkness', `中に光の覆いがある（"${pathName(n)}"）`, false);
      }
      for (const c of n.children) visit(c);
    };
    visit(root);
  }

  /** 部分木の、描くものの外接矩形（デバイス画素、node の平行移動からの相対）。境界の分からないものがあれば null。 */
  private subtreeBounds(node: Node, m: Mat): Region | null {
    let r: Region | null = null;
    let unknown = false;
    const visit = (n: Node) => {
      if (!n.visible || n.opacity <= 0) return;
      const draws = n instanceof Shape || n instanceof Sprite || n.drawSelf !== undefined;
      if (draws) {
        const lb = n.localBounds();
        if (lb === null) unknown = true;
        else {
          const b = aabb(multiply(this.base, n.world), lb);
          const q = {
            x0: b.x - m[4],
            y0: b.y - m[5],
            x1: b.x + b.width - m[4],
            y1: b.y + b.height - m[5],
          };
          r = r ? union(r, q) : q;
        }
      }
      for (const c of n.children) visit(c);
    };
    visit(node);
    if (unknown) return null;
    return r ?? EMPTY;
  }

  /** しばらく使われていない焼いた画像を捨てる。need を足すと上限を越えるなら、古いものから捨てる。 */
  private evictCaches(need = 0): void {
    const lim = this.cacheLimits;
    for (const [n, e] of this.caches) {
      if (this.frameNo - e.lastUsed > lim.keepFrames) {
        this.cachePixels -= e.pixels;
        this.caches.delete(n);
      }
    }
    if (need > 0 && this.cachePixels + need > lim.maxPixels) {
      const old = [...this.caches.entries()]
        .filter(([, e]) => e.lastUsed < this.frameNo && e.canvas)
        .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
      for (const [n, e] of old) {
        if (this.cachePixels + need <= lim.maxPixels) break;
        this.cachePixels -= e.pixels;
        this.caches.delete(n);
      }
    }
  }

  /**
   * まだ場面に出ていない部分木を、先に焼いておく（めくりで次に来るページの層など）。
   * node.cache が true で、一度でも描いたあと（画面の倍率が分かってから）に効く。
   * node の world は呼ぶ側が更新しておく。平行移動だけ違う位置に出たときは、そのまま使われる。
   * すでに焼いてあれば何もしない（捨てられないよう、使った印だけ付ける）。焼いたら true。
   * bake = false なら印を付けるだけで焼かない。
   */
  prepare(node: Node, bake = true): boolean {
    if (!node.cache || !this.caching || this.frameNo === 0) return false;
    const m = multiply(this.base, node.world);
    const lin: [number, number, number, number] = [m[0], m[1], m[2], m[3]];
    const [nums, objs] = signature(node);
    const e = this.caches.get(node);
    if (
      e &&
      e.dw === this.width &&
      e.dh === this.height &&
      sameNums(e.lin, lin) &&
      sameNums(e.sigNums, nums) &&
      sameObjs(e.sigObjs, objs)
    ) {
      e.lastUsed = this.frameNo;
      return false;
    }
    if (!bake) return false;
    const bounds = this.subtreeBounds(node, m);
    if (bounds === null) return false;
    const entry = this.bake(node, m, bounds, nums, objs, e, true);
    return entry.canvas !== null;
  }

  /** 焼いた画像をすべて捨てる。 */
  clearCaches(): void {
    this.caches.clear();
    this.cachePixels = 0;
  }

  /**
   * 焼いた部分木（owner）ごと、種類（kind）ごとに一度だけ警告する。
   * frozen = true は「焼いた絵が止まってしまう」種類（時刻・コマ番号・光・動き・リグ）。
   */
  private warnOnce(owner: Node, kind: string, message: string, frozen = true): void {
    const key = `${owner.id}:${kind}`;
    if (this.warned.has(key)) return;
    this.warned.add(key);
    if (typeof console === 'undefined') return;
    const tail = frozen
      ? '焼いた絵はその時の姿で止まる（素材が読んだ値の変化は見えない）。動く部分は別の Plane / Group に分けるか、cache を外す（README §17）'
      : '動く部分は別の Plane / Group に分けるか、cache を外す（README §17）';
    console.warn(`[stage] cache "${pathName(owner)}": ${message}。${tail}`);
  }

  private layer(depth: number): CanvasLike {
    let c = this.layers[depth];
    if (!c || c.width !== this.width || c.height !== this.height) {
      c = makeCanvas(this.width, this.height);
      this.layers[depth] = c;
    }
    return c;
  }

  // -------------------------------------------------------------------------
  // デバッグ表示（デバイス画素で描く）

  private drawDebug(scene: Scene, debug: DebugFlags): void {
    const ctx = this.ctx;
    const dpr = Math.max(1, scaleOf(this.base) * 2.2);
    const lw = Math.max(1, dpr * 0.6);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = `${Math.round(11 * Math.max(1, dpr / 1.5))}px sans-serif`;
    ctx.textBaseline = 'top';

    scene.sortedPlanes().forEach((plane, pi) => {
      const color = PLANE_COLORS[pi % PLANE_COLORS.length] as string;
      let union: Rect | null = null;
      const visit = (node: Node) => {
        if (!node.visible) return;
        const lb = node.localBounds();
        if (lb) {
          const r = this.deviceAabb(node, lb);
          union = union ? unionRect(union, r) : r;
          if (debug.bounds) {
            ctx.strokeStyle = color;
            ctx.lineWidth = lw;
            ctx.setLineDash([4 * lw, 3 * lw]);
            ctx.strokeRect(r.x, r.y, r.width, r.height);
            ctx.setLineDash([]);
          }
        }
        if (debug.pivots && node.matrix === null && node !== plane) {
          const [x, y] = apply(multiply(this.base, node.world), node.pivotX, node.pivotY);
          ctx.strokeStyle = '#111';
          ctx.lineWidth = lw;
          const s = 6 * lw;
          ctx.beginPath();
          ctx.moveTo(x - s, y);
          ctx.lineTo(x + s, y);
          ctx.moveTo(x, y - s);
          ctx.lineTo(x, y + s);
          ctx.stroke();
        }
        if (debug.joints && node instanceof Rig) this.drawJoints(node, lw);
        for (const c of node.sortedChildren()) visit(c);
      };
      visit(plane);
      if (debug.planes && union) {
        const u = union as Rect;
        const label = `P${pi} ${plane.name} d=${plane.depth}`;
        const tw = ctx.measureText(label).width;
        const th = parseInt(ctx.font, 10) * 1.3;
        // 画面の外にはみ出す層でも読めるよう、ラベルは画面の中に寄せる（層ごとに段をずらす）
        const lx = Math.min(Math.max(u.x, 4), this.width - tw - 12);
        const ly = Math.min(Math.max(u.y, 4 + pi * (th + 4)), this.height - th - 4);
        ctx.fillStyle = color;
        ctx.fillRect(lx, ly, tw + 8, th);
        ctx.fillStyle = '#fff';
        ctx.fillText(label, lx + 4, ly + 2);
      }
    });
  }

  private drawJoints(rig: Rig, lw: number): void {
    const ctx = this.ctx;
    for (const j of rig.debugJoints()) {
      const [x, y] = apply(this.base, j.x, j.y);
      if (j.px !== undefined && j.py !== undefined) {
        const [px, py] = apply(this.base, j.px, j.py);
        ctx.strokeStyle = 'rgba(0,120,255,0.8)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      if (j.tip) {
        const [tx, ty] = apply(this.base, j.tip[0], j.tip[1]);
        ctx.strokeStyle = 'rgba(255,0,120,0.85)';
        ctx.lineWidth = lw * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(255,0,120,1)';
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(x, y, 3.5 * lw, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private deviceAabb(node: Node, r: Rect): Rect {
    const m = multiply(this.base, node.world);
    const pts = [
      apply(m, r.x, r.y),
      apply(m, r.x + r.width, r.y),
      apply(m, r.x, r.y + r.height),
      apply(m, r.x + r.width, r.y + r.height),
    ];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
}

function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

function aabb(m: Readonly<Mat>, r: Rect): Rect {
  const [ax, ay] = apply(m, r.x, r.y);
  const [bx, by] = apply(m, r.x + r.width, r.y);
  const [cx, cy] = apply(m, r.x, r.y + r.height);
  const [dx, dy] = apply(m, r.x + r.width, r.y + r.height);
  const x = Math.min(ax, bx, cx, dx);
  const y = Math.min(ay, by, cy, dy);
  return { x, y, width: Math.max(ax, bx, cx, dx) - x, height: Math.max(ay, by, cy, dy) - y };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function intersect(a: Region, b: Region): Region | null {
  const r = {
    x0: Math.max(a.x0, b.x0),
    y0: Math.max(a.y0, b.y0),
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
  };
  return r.x1 > r.x0 && r.y1 > r.y0 ? r : null;
}

function union(a: Region, b: Region): Region {
  return {
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  };
}

function contains(outer: Region, inner: Region): boolean {
  const eps = 1e-6;
  return (
    inner.x0 >= outer.x0 - eps &&
    inner.y0 >= outer.y0 - eps &&
    inner.x1 <= outer.x1 + eps &&
    inner.y1 <= outer.y1 + eps
  );
}

const frac = (v: number) => v - Math.floor(v);

/**
 * 焼いた部分木の「見た目の鍵」。子の相対的な姿、不透明度、表示、重ね順、invalidate の回数、
 * 形・素材・画像の同一性。これが変わったら焼き直す。
 */
export function signature(root: Node): [number[], unknown[]] {
  const nums: number[] = [];
  const objs: unknown[] = [];
  const inv = invert(root.world);
  const visit = (n: Node) => {
    nums.push(n.id, n.visible ? 1 : 0, n.revision);
    if (!n.visible) return;
    if (n !== root) {
      const r = multiply(inv, n.world);
      nums.push(r[0], r[1], r[2], r[3], r[4], r[5], n.opacity);
      objs.push(n.blend);
    }
    if (n instanceof Shape) objs.push(n.path, n.material);
    else if (n instanceof Sprite) objs.push(n.image, n.width, n.height);
    for (const c of n.sortedChildren()) visit(c);
  };
  visit(root);
  return [nums, objs];
}

function sameNums(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs((a[i] as number) - (b[i] as number)) > 1e-6) return false;
  }
  return true;
}

function sameObjs(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function pathName(n: Node): string {
  const parts: string[] = [];
  for (let p: Node | null = n; p; p = p.parent) parts.unshift(p.name || `#${p.id}`);
  return parts.join('/');
}
