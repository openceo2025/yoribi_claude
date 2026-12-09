// Stage：canvas と Scene と時計をつなぐ。
//
//   const stage = new Stage({ canvas, seed: 7 });
//   stage.scene.add(new Plane('back', { depth: 0 })).add(shape);
//   stage.start();            // 実時間で進める（requestAnimationFrame）
//   stage.renderAt(1200);     // または、任意の時刻を描く（時計を seek して 1 枚）

import type { FrameRate } from './anim.ts';
import { Clock } from './clock.ts';
import type { Rect } from './math.ts';
import { Scene, type Node } from './node.ts';
import { pick } from './pick.ts';
import { Canvas2DRenderer, type DebugFlags } from './render/canvas2d.ts';
import { computeViewport, screenToDesign, type Viewport } from './viewport.ts';

export interface StageOptions {
  canvas: HTMLCanvasElement;
  scene?: Scene;
  clock?: Clock;
  /** 乱数の seed。同じ seed・同じ時刻なら同じ絵 */
  seed?: number;
  /** devicePixelRatio の上限。既定 2 */
  maxPixelRatio?: number;
  /** 全体の再生の質。null（既定）はなめらか、数値はコマ打ちの fps */
  frameRate?: FrameRate;
  /** ステージの外（横長の窓の左右）の色 */
  paper?: string;
  /** ステージの地の色（層の後ろ） */
  background?: string;
  debug?: DebugFlags;
  /** canvas の大きさの変化に自動で追従する。既定 true */
  autoResize?: boolean;
  /**
   * 画面の大きさに関係なく、この画素数で描く（書き出し用。1080×1920 なら安全域ちょうど）。
   * DPR は 1 として扱い、canvas の CSS の大きさは見た目だけに使う。
   */
  fixedSize?: { width: number; height: number } | null;
}

export interface FrameStats {
  /** 直前の update + 描画にかかった時間（ms） */
  renderMs: number;
  frames: number;
}

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly scene: Scene;
  readonly clock: Clock;
  readonly renderer: Canvas2DRenderer;
  seed: number;
  frameRate: FrameRate;
  maxPixelRatio: number;
  paper: string;
  background: string;
  fixedSize: { width: number; height: number } | null;
  debug: DebugFlags | undefined;
  viewport: Viewport;
  pixelRatio = 1;
  readonly stats: FrameStats = { renderMs: 0, frames: 0 };
  /** 毎フレーム、描く直前に呼ばれる（時計を進めたあと） */
  onFrame: ((t: number) => void) | null = null;

  private raf = 0;
  private last = 0;
  private observer: ResizeObserver | null = null;

  constructor(o: StageOptions) {
    this.canvas = o.canvas;
    this.scene = o.scene ?? new Scene();
    this.clock = o.clock ?? new Clock();
    this.seed = o.seed ?? 1;
    this.frameRate = o.frameRate ?? null;
    this.maxPixelRatio = o.maxPixelRatio ?? 2;
    this.paper = o.paper ?? '#e8e4dc';
    this.background = o.background ?? this.paper;
    this.debug = o.debug;
    this.fixedSize = o.fixedSize ?? null;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D が使えない');
    this.renderer = new Canvas2DRenderer(ctx);
    this.viewport = computeViewport(1, 1);
    this.resize();
    if (o.autoResize ?? true) {
      this.observer = new ResizeObserver(() => {
        this.resize();
        this.render();
      });
      this.observer.observe(this.canvas);
    }
  }

  /** canvas の CSS の大きさを測り直し、画素の大きさを合わせる。 */
  resize(): void {
    if (this.fixedSize) {
      const { width, height } = this.fixedSize;
      this.pixelRatio = 1;
      if (this.canvas.width !== width) this.canvas.width = width;
      if (this.canvas.height !== height) this.canvas.height = height;
      this.viewport = computeViewport(width, height);
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(this.maxPixelRatio, globalThis.devicePixelRatio || 1);
    this.pixelRatio = dpr;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.viewport = computeViewport(rect.width, rect.height);
  }

  /** いま見えている設計空間の矩形（安全域 1080×1920 の外も含む）。 */
  visibleRect(): Rect {
    return { ...this.viewport.visible };
  }

  /** 時刻 t（既定は時計の時刻）の姿を決めて描く。 */
  render(t = this.clock.time): void {
    const t0 = performance.now();
    this.scene.update(t, { frameRate: this.frameRate, seed: this.seed });
    const vp = this.viewport;
    const d = this.pixelRatio;
    this.renderer.render(
      this.scene,
      {
        matrix: [vp.scale * d, 0, 0, vp.scale * d, vp.offsetX * d, vp.offsetY * d],
        clip: {
          x: Math.round(vp.stage.x * d),
          y: Math.round(vp.stage.y * d),
          width: Math.round(vp.stage.width * d),
          height: Math.round(vp.stage.height * d),
        },
        paper: this.paper,
        background: this.background,
      },
      this.debug,
    );
    this.stats.renderMs = performance.now() - t0;
    this.stats.frames++;
  }

  /** 時計を t へ飛ばして描く。 */
  renderAt(t: number): void {
    this.clock.seek(t);
    this.onFrame?.(t);
    this.render(t);
  }

  /** 実時間で時計を進めながら描き続ける。 */
  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(100, now - this.last);
      this.last = now;
      const t = this.clock.advance(dt);
      this.onFrame?.(t);
      this.render(t);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /**
   * 見本画面の決まりどおりに動かす：t から始め、freeze なら 1 枚だけ描いて止まる。
   * （parseStageQuery の結果をそのまま渡せる）
   */
  run(o: { t?: number | undefined; freeze?: boolean | undefined } = {}): void {
    this.renderAt(o.t ?? this.clock.time);
    if (!o.freeze) this.start();
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get running(): boolean {
    return this.raf !== 0;
  }

  /** 画面の点（canvas 内の CSS 画素）→ 設計空間 */
  toDesign(cssX: number, cssY: number): [number, number] {
    if (this.fixedSize) {
      // CSS の大きさと描く画素数が違う：画素へ直してから
      const r = this.canvas.getBoundingClientRect();
      const kx = r.width > 0 ? this.fixedSize.width / r.width : 1;
      const ky = r.height > 0 ? this.fixedSize.height / r.height : 1;
      return screenToDesign(this.viewport, cssX * kx, cssY * ky);
    }
    return screenToDesign(this.viewport, cssX, cssY);
  }

  /** 画面の点（canvas 内の CSS 画素）で、いちばん手前の操作対象の Node。 */
  pick(cssX: number, cssY: number): Node | null {
    const [x, y] = this.toDesign(cssX, cssY);
    return pick(this.scene, x, y);
  }

  destroy(): void {
    this.stop();
    this.observer?.disconnect();
    this.observer = null;
  }
}
