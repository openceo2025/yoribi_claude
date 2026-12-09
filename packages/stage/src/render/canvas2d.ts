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

export class Canvas2DRenderer {
  readonly ctx: CanvasRenderingContext2D;
  private readonly scratches = new Map<string, CanvasLike>();
  private readonly memos = new Map<string, unknown>();
  private layers: CanvasLike[] = [];
  private base: Mat = [1, 0, 0, 1, 0, 0];
  private scene: Scene | null = null;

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
    for (const p of scene.sortedPlanes()) this.renderNode(p, ctx, 1, undefined, 0);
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
    let inv: Mat | null = null;
    return {
      node,
      time: node.time,
      frame: node.frame,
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
