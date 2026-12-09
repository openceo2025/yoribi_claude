// Camera：夜の島のように、画面より広い世界を見せる。
//
//   const camera = new Camera({ world: { x: 0, y: 0, width: 3240, height: 5760 } });
//   camera.add(groundPlane, figuresPlane, darknessPlane);   // カメラに合わせて動かす層
//   camera.lookAt(fireX, fireY);                             // すぐにそこを見る
//   stage.onFrame = (t) => {
//     camera.follow(walker.x, walker.y, dt);                 // なめらかに追う（dt は ms）
//     camera.apply(stage.visibleRect());                     // 層の位置と拡縮を決める
//   };
//   const [wx, wy] = camera.toWorld(...stage.toDesign(cssX, cssY)); // 画面 → 世界
//
// - 世界の座標は設計空間と同じ単位。camera.x / y は「画面の真ん中に来る世界の点」。
// - 世界の端で止まる（見えている範囲が世界の外に出ない）。世界が画面より小さい向きは中央に置く。
// - follow は臨界減衰のばね（行き過ぎない）。dt に依存しない形なので、60fps でも 30fps でも同じ道を通る。
//   seek しても同じ絵にしたいときは followPath（0 から一定の刻みで追い直す）を使う。

import { clamp, type Rect } from './math.ts';
import type { Plane } from './node.ts';

export interface CameraOptions {
  /** 世界の範囲（設計空間の単位） */
  world: Rect;
  x?: number;
  y?: number;
  zoom?: number;
  /** 追従の速さ（rad/s）。大きいほど速く追いつく。既定 3.2（約 1 秒でほぼ追いつく） */
  stiffness?: number;
  /** 追従しない遊び（単位）。対象がこの範囲で動いてもカメラは動かない。既定 0 */
  deadZone?: number;
}

/** 層ごとの動き方。parallax 1 で世界と一緒に動く（既定）。0.5 なら半分だけ（遠景） */
export interface CameraLayer {
  plane: Plane;
  parallax: number;
}

export class Camera {
  world: Rect;
  x: number;
  y: number;
  zoom: number;
  stiffness: number;
  deadZone: number;
  /** 追従の速さ（単位/ms）。follow が使う */
  vx = 0;
  vy = 0;
  readonly layers: CameraLayer[] = [];
  /** 最後に apply したときの見えている設計空間 */
  private view: Rect = { x: 0, y: 0, width: 1080, height: 1920 };

  constructor(o: CameraOptions) {
    this.world = o.world;
    this.x = o.x ?? o.world.x + o.world.width / 2;
    this.y = o.y ?? o.world.y + o.world.height / 2;
    this.zoom = o.zoom ?? 1;
    this.stiffness = o.stiffness ?? 3.2;
    this.deadZone = o.deadZone ?? 0;
  }

  /** カメラに合わせて動かす層を足す。 */
  add(...planes: Plane[]): this {
    for (const plane of planes) this.layers.push({ plane, parallax: 1 });
    return this;
  }

  addParallax(plane: Plane, parallax: number): this {
    this.layers.push({ plane, parallax });
    return this;
  }

  /** すぐにその点を見る（端で止める）。 */
  lookAt(x: number, y: number, view: Rect = this.view): this {
    this.view = view;
    const [cx, cy] = clampCenter(x, y, this.zoom, this.world, view);
    this.x = cx;
    this.y = cy;
    this.vx = 0;
    this.vy = 0;
    return this;
  }

  /**
   * 対象 (tx, ty) へ dt（ms）ぶん、なめらかに近づく（臨界減衰のばね。行き過ぎない）。
   * 端で止める。
   */
  follow(tx: number, ty: number, dt: number, view: Rect = this.view): this {
    this.view = view;
    const [gx, gy] = clampCenter(
      applyDeadZone(this.x, tx, this.deadZone),
      applyDeadZone(this.y, ty, this.deadZone),
      this.zoom,
      this.world,
      view,
    );
    const w = this.stiffness;
    const s = Math.max(0, dt) / 1000;
    const step = (pos: number, vel: number, goal: number): [number, number] => {
      // 臨界減衰ばねの厳密解（dt の刻みに依存しない）
      const x0 = pos - goal;
      const v0 = vel * 1000;
      const e = Math.exp(-w * s);
      const x = (x0 + (v0 + w * x0) * s) * e;
      const v = (v0 - w * (v0 + w * x0) * s) * e;
      return [goal + x, v / 1000];
    };
    [this.x, this.vx] = step(this.x, this.vx, gx);
    [this.y, this.vy] = step(this.y, this.vy, gy);
    const [cx, cy] = clampCenter(this.x, this.y, this.zoom, this.world, view);
    if (cx !== this.x) this.vx = 0;
    if (cy !== this.y) this.vy = 0;
    this.x = cx;
    this.y = cy;
    return this;
  }

  /** 層の位置と拡縮を決める。view は stage.visibleRect()。 */
  apply(view: Rect): this {
    this.view = view;
    const [cx, cy] = clampCenter(this.x, this.y, this.zoom, this.world, view);
    this.x = cx;
    this.y = cy;
    const sx = view.x + view.width / 2;
    const sy = view.y + view.height / 2;
    for (const l of this.layers) {
      const z = this.zoom;
      // parallax p：世界の点 (wx, wy) の画面での位置 = 中央 + (w - cam*p)·zoom
      l.plane.x = sx - cx * l.parallax * z;
      l.plane.y = sy - cy * l.parallax * z;
      l.plane.scaleX = z;
      l.plane.scaleY = z;
    }
    return this;
  }

  /** 設計空間の点 → 世界の点（parallax 1 の層の座標）。 */
  toWorld(dx: number, dy: number, view: Rect = this.view): [number, number] {
    const sx = view.x + view.width / 2;
    const sy = view.y + view.height / 2;
    return [this.x + (dx - sx) / this.zoom, this.y + (dy - sy) / this.zoom];
  }

  /** 世界の点 → 設計空間の点。 */
  toDesign(wx: number, wy: number, view: Rect = this.view): [number, number] {
    const sx = view.x + view.width / 2;
    const sy = view.y + view.height / 2;
    return [sx + (wx - this.x) * this.zoom, sy + (wy - this.y) * this.zoom];
  }

  /** いま見えている世界の矩形。 */
  visibleWorld(view: Rect = this.view): Rect {
    const w = view.width / this.zoom;
    const h = view.height / this.zoom;
    return { x: this.x - w / 2, y: this.y - h / 2, width: w, height: h };
  }
}

function applyDeadZone(cur: number, target: number, dz: number): number {
  if (dz <= 0) return target;
  const d = target - cur;
  if (Math.abs(d) <= dz) return cur;
  return target - Math.sign(d) * dz;
}

/**
 * 画面の中央に来る世界の点を、見えている範囲が世界の外に出ないよう制限する。
 * 世界がその向きで画面より小さければ、世界の中央に置く。
 */
export function clampCenter(
  x: number,
  y: number,
  zoom: number,
  world: Rect,
  view: Rect,
): [number, number] {
  const hw = view.width / zoom / 2;
  const hh = view.height / zoom / 2;
  const cx =
    world.width <= hw * 2
      ? world.x + world.width / 2
      : clamp(x, world.x + hw, world.x + world.width - hw);
  const cy =
    world.height <= hh * 2
      ? world.y + world.height / 2
      : clamp(y, world.y + hh, world.y + world.height - hh);
  return [cx, cy];
}

/**
 * seek しても同じ絵になる追従：時刻 0 の位置から、一定の刻み（既定 1/60 秒）で t まで追い直す。
 * targetAt(t) は対象の位置を時刻の関数で返す（台本で歩く見本など）。
 */
export function followPath(
  camera: Camera,
  targetAt: (t: number) => [number, number],
  t: number,
  view: Rect,
  step = 1000 / 60,
): Camera {
  const [x0, y0] = targetAt(0);
  camera.lookAt(x0, y0, view);
  const n = Math.max(0, Math.floor(t / step));
  for (let i = 1; i <= n; i++) {
    const [tx, ty] = targetAt(i * step);
    camera.follow(tx, ty, step, view);
  }
  const rest = t - n * step;
  if (rest > 0) {
    const [tx, ty] = targetAt(t);
    camera.follow(tx, ty, rest, view);
  }
  return camera;
}
