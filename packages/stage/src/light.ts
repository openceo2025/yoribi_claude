// 光：夜の火のまわりだけを明るくする。
//
//   const fire = new Light({ anchor: fireNode, radius: 900, color: '#ffb060', flicker: { amount: 0.08 } });
//   const lights = new LightField([fire]);
//   stage.scene.lights = lights;                      // 素材が state.light() で光の情報を読めるようになる
//   topPlane.add(new Darkness(lights, paperRings({ steps: 3 })));   // 暗さの覆い（いちばん手前の層に置く）
//
// 二つの使い方を、絵柄の側が選ぶ：
// 1. 暗さの覆い（Darkness）：全体を暗くし、光源のまわりだけ明るくする。描き方は DarknessStyle で差し替える。
//    標準は smoothDarkness（なめらかな減衰）と paperRings（段のある切り紙の輪）。
// 2. Node ごとの光の情報：素材の中で state.light() を呼ぶと、その Node から見た光の向き・距離・強さが返る。
//    「火の側だけ明るい色で塗る」「火と反対側に影を落とす」を素材で書ける（/lab/night の見本）。
//
// 光の揺らぎは時刻の関数（同じ時刻なら同じ明るさ）。

import { apply, invert, multiply, scaleOf, type Mat } from './math.ts';
import { cutPaper, circle } from './cut.ts';
import type { CanvasLike, Ctx2D, DrawState } from './material.ts';
import { Node } from './node.ts';
import type { PaperPath } from './path.ts';
import { formatColor, parseColor } from './color.ts';
import { hash, noise1, rng } from './random.ts';
import { toPath2D } from './render/canvas2d.ts';

export interface FlickerOptions {
  /** 明るさの揺れ（0.1 で ±10%）。既定 0.08 */
  amount?: number;
  /** 大きさの揺れ（0.03 で ±3%）。既定 amount の半分 */
  radiusAmount?: number;
  /** 揺れの速さ（1 秒あたりの変化の回数）。既定 6 */
  speed?: number;
  seed?: number;
}

export interface LightOptions {
  /** 光の位置の基準になる Node（火など）。省略時は設計空間の点 */
  anchor?: Node | null;
  /** anchor のローカル座標での位置。既定 (0, 0) */
  x?: number;
  y?: number;
  /** 光の届く半径（anchor のローカルの単位） */
  radius: number;
  /** 強さ 0..1。既定 1 */
  intensity?: number;
  /** 光の色（暖かい火なら '#ffb060' など）。覆いの描き方が使う */
  color?: string;
  flicker?: FlickerOptions | null;
}

/** ある時刻の光（設計空間）。 */
export interface LightState {
  light: Light;
  x: number;
  y: number;
  radius: number;
  intensity: number;
  color: string;
}

export class Light {
  anchor: Node | null;
  x: number;
  y: number;
  radius: number;
  intensity: number;
  color: string;
  flicker: Required<FlickerOptions> | null;

  constructor(o: LightOptions) {
    this.anchor = o.anchor ?? null;
    this.x = o.x ?? 0;
    this.y = o.y ?? 0;
    this.radius = o.radius;
    this.intensity = o.intensity ?? 1;
    this.color = o.color ?? '#ffb060';
    const f = o.flicker === undefined ? {} : o.flicker;
    this.flicker = f
      ? {
          amount: f.amount ?? 0.08,
          radiusAmount: f.radiusAmount ?? (f.amount ?? 0.08) / 2,
          speed: f.speed ?? 6,
          seed: f.seed ?? 1,
        }
      : null;
  }

  /** 時刻 t の光（設計空間の位置と半径）。anchor の world は update 済みであること。 */
  at(t: number): LightState {
    const m = this.anchor ? this.anchor.world : null;
    const [x, y] = m ? apply(m, this.x, this.y) : [this.x, this.y];
    const k = m ? scaleOf(m) : 1;
    let intensity = this.intensity;
    let radius = this.radius * k;
    const f = this.flicker;
    if (f) {
      const s = (t / 1000) * f.speed;
      // ゆっくりした揺れと速い揺れを重ねる
      const n = 0.65 * noise1(f.seed, s) + 0.35 * noise1(f.seed + 7, s * 2.7);
      intensity *= 1 + f.amount * n;
      radius *= 1 + f.radiusAmount * noise1(f.seed + 13, s * 0.8);
    }
    return { light: this, x, y, radius, intensity, color: this.color };
  }
}

/** Node から見た光（素材が state.light() で受け取る）。 */
export interface LightSample {
  /** Node（の原点）から、いちばん強く効いている光へ向かう単位ベクトル（設計空間の向き） */
  dirX: number;
  dirY: number;
  /** その光までの距離を、光の半径で割ったもの（0 で光の中心、1 で光の届く端） */
  distance: number;
  /** 効いている明るさ 0..1（すべての光の和を 1 で切る） */
  intensity: number;
  /** いちばん強く効いている光 */
  light: LightState | null;
}

/** 光の集まり。scene.lights に置くと、素材から state.light() で読める。 */
export class LightField {
  readonly lights: Light[];
  /** 減衰の形（d は距離/半径 0..1 → 明るさの倍率）。既定はなめらか */
  falloff: (d: number) => number = (d) => {
    const u = Math.max(0, 1 - d);
    return u * u * (3 - 2 * u);
  };
  private cacheTime = NaN;
  private cache: LightState[] = [];

  constructor(lights: Light[] = []) {
    this.lights = lights;
  }

  add(light: Light): Light {
    this.lights.push(light);
    this.cacheTime = NaN;
    return light;
  }

  /** 時刻 t の光（設計空間）。同じ t の間は使い回す。 */
  states(t: number): LightState[] {
    if (t !== this.cacheTime) {
      this.cache = this.lights.map((l) => l.at(t));
      this.cacheTime = t;
    }
    return this.cache;
  }

  /** 新しいフレームの前に（anchor が動いたので）測り直す。 */
  invalidate(): void {
    this.cacheTime = NaN;
  }

  /** 設計空間の点 (x, y) での光。 */
  sample(x: number, y: number, t: number): LightSample {
    let best: LightState | null = null;
    let bestI = 0;
    let total = 0;
    let bestD = Infinity;
    for (const s of this.states(t)) {
      const d = Math.hypot(s.x - x, s.y - y) / Math.max(1e-6, s.radius);
      const i = s.intensity * this.falloff(Math.min(1, d));
      total += i;
      if (i > bestI || (best === null && d < bestD)) {
        best = s;
        bestI = i;
        bestD = d;
      }
    }
    if (!best) return { dirX: 0, dirY: -1, distance: Infinity, intensity: 0, light: null };
    const dx = best.x - x;
    const dy = best.y - y;
    const len = Math.hypot(dx, dy) || 1;
    return {
      dirX: dx / len,
      dirY: dy / len,
      distance: bestD,
      intensity: Math.min(1, total),
      light: best,
    };
  }
}

// ---------------------------------------------------------------------------
// 暗さの覆い

/** 覆いの描き方に渡す光（デバイス画素）。 */
export interface LitSpot {
  x: number;
  y: number;
  radius: number;
  intensity: number;
  color: string;
  index: number;
  light: Light;
}

export interface DarknessContext {
  width: number;
  height: number;
  /** 設計空間 1 単位が何デバイス画素か */
  unit: number;
  time: number;
  frame: number;
  seed: number;
  state: DrawState;
}

export interface DarknessStyle {
  /**
   * 作業用キャンバス g（デバイス画素、変換なし、透明に消してある）に覆いを描く。
   * 描いたものがそのまま場面の上に重なる（暗い所は暗い色、光の所は透明か暖かい色）。
   */
  draw(g: Ctx2D, spots: readonly LitSpot[], o: DarknessContext): void;
  /**
   * 作業用キャンバスの細かさ（画面の画素に対する割合、0 < r <= 1。既定 1）。
   * 0.5 なら縦横半分で作って拡大して重ねる（ぼけた減衰なら見た目は変わらず、塗る量が 1/4 になる）。
   * spots と o の寸法は、この細かさに合わせて渡される。
   */
  readonly resolution?: number;
  /**
   * 作業用キャンバスを使わずに、場面の上へ直接描く（変換なし、デバイス画素）。できたら true。
   * 光が 1 つのときなど、重ね方で同じ絵が描けるときの近道（作業用キャンバスの塗りと転送を省く）。
   */
  drawDirect?(ctx: Ctx2D, spots: readonly LitSpot[], o: DarknessContext): boolean;
}

/** 暗さの覆い。いちばん手前の層（カメラに合わせて動く層）に置く。 */
export class Darkness extends Node {
  field: LightField;
  style: DarknessStyle;

  constructor(field: LightField, style: DarknessStyle, name = 'darkness') {
    super(name);
    this.field = field;
    this.style = style;
  }

  override drawSelf(ctx: CanvasRenderingContext2D, state: DrawState): void {
    // 設計空間 → デバイス画素 = deviceMatrix · world⁻¹
    const base: Mat = multiply(state.deviceMatrix as Mat, invert(this.world));
    const unit = scaleOf(base);
    const spots: LitSpot[] = this.field.states(this.time).map((s, index) => {
      const [x, y] = apply(base, s.x, s.y);
      return {
        x,
        y,
        radius: s.radius * unit,
        intensity: s.intensity,
        color: s.color,
        index,
        light: s.light,
      };
    });
    if (this.style.drawDirect) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const done = this.style.drawDirect(ctx, spots, {
        width: state.deviceWidth,
        height: state.deviceHeight,
        unit,
        time: this.time,
        frame: this.frame,
        seed: this.worldSeed,
        state,
      });
      ctx.restore();
      if (done) return;
    }
    const res = Math.min(1, Math.max(0.1, this.style.resolution ?? 1));
    const canvas = res === 1 ? state.scratch('darkness') : this.small(state, res);
    if (res !== 1) {
      for (const s of spots) {
        s.x *= res;
        s.y *= res;
        s.radius *= res;
      }
    }
    const g = canvas.getContext('2d') as Ctx2D;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, canvas.width, canvas.height);
    this.style.draw(g, spots, {
      width: canvas.width,
      height: canvas.height,
      unit: unit * res,
      time: this.time,
      frame: this.frame,
      seed: this.worldSeed,
      state,
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (res === 1) ctx.drawImage(canvas, 0, 0);
    else {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'low';
      ctx.drawImage(canvas, 0, 0, canvas.width / res, canvas.height / res);
    }
    ctx.restore();
  }

  private smallCanvas: CanvasLike | null = null;

  /** 細かさ res の作業用キャンバス（画面の大きさ × res を切り上げ。拡大して画面をちょうど覆う）。 */
  private small(state: DrawState, res: number): CanvasLike {
    const w = Math.ceil(state.deviceWidth * res);
    const h = Math.ceil(state.deviceHeight * res);
    let c = this.smallCanvas;
    if (!c || c.width !== w || c.height !== h) {
      c = state.createCanvas(w, h);
      this.smallCanvas = c;
    }
    return c;
  }
}

export interface SmoothDarknessOptions {
  /** 暗さの色（不透明度込み）。既定 'rgba(8, 10, 26, 0.9)' */
  color?: string;
  /** 光のまわりに足す暖かい色の強さ 0..1。既定 0.22 */
  glow?: number;
  /** 光の半径のうち、まったく暗くない芯の割合。既定 0.15 */
  core?: number;
  /** 作業用キャンバスの細かさ。既定 0.5（半分で作って拡大する） */
  resolution?: number;
  /** 光が 1 つなら作業用キャンバスを使わずに直接重ねる（同じ絵で速い）。既定 true */
  direct?: boolean;
}

/** なめらかな減衰の覆い。 */
export function smoothDarkness(o: SmoothDarknessOptions = {}): DarknessStyle {
  const color = o.color ?? 'rgba(8, 10, 26, 0.9)';
  const glow = o.glow ?? 0.22;
  const core = o.core ?? 0.15;
  const base = parseColor(color);
  const dark = (k: number) => formatColor([base[0], base[1], base[2], base[3] * k]);
  return {
    resolution: o.resolution ?? 0.5,
    // 光が 1 つなら、暖かい色 → 暗さ（光の所ほど薄い放射グラデーション）の順に直接重ねれば同じ絵になる
    drawDirect(ctx, spots, c) {
      if (o.direct === false || spots.length > 1) return false;
      const s = spots[0];
      if (!s) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, c.width, c.height);
        return true;
      }
      const r = Math.max(1, s.radius);
      const a = Math.min(1, s.intensity);
      if (glow > 0) {
        const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
        grad.addColorStop(0, hexA(s.color, glow * s.intensity));
        grad.addColorStop(0.6, hexA(s.color, glow * 0.4 * s.intensity));
        grad.addColorStop(1, hexA(s.color, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(s.x - r, s.y - r, r * 2, r * 2);
      }
      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      grad.addColorStop(0, dark(1 - a));
      grad.addColorStop(core, dark(1 - a));
      grad.addColorStop(0.55, dark(1 - a * 0.55));
      grad.addColorStop(1, dark(1));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, c.width, c.height);
      return true;
    },
    draw(g, spots, c) {
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-out';
      for (const s of spots) {
        const r = Math.max(1, s.radius);
        const grad = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
        const a = Math.min(1, s.intensity);
        grad.addColorStop(0, `rgba(0,0,0,${a})`);
        grad.addColorStop(core, `rgba(0,0,0,${a})`);
        grad.addColorStop(0.55, `rgba(0,0,0,${a * 0.55})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(s.x - r, s.y - r, r * 2, r * 2);
      }
      if (glow > 0) {
        // 抜いた所（光の中）の後ろに暖かい色を敷く
        g.globalCompositeOperation = 'destination-over';
        for (const s of spots) {
          const r = Math.max(1, s.radius);
          const grad = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
          grad.addColorStop(0, hexA(s.color, glow * s.intensity));
          grad.addColorStop(0.6, hexA(s.color, glow * 0.4 * s.intensity));
          grad.addColorStop(1, hexA(s.color, 0));
          g.fillStyle = grad;
          g.fillRect(s.x - r, s.y - r, r * 2, r * 2);
        }
      }
    },
  };
}

export interface PaperRingsOptions {
  /** 輪の数 2..4。既定 3 */
  steps?: number;
  /** いちばん外（光の届かない所）の色。既定 'rgba(8, 10, 26, 0.9)' */
  color?: string;
  /**
   * 外側から内側へ、各段の色（steps 個）。省略時は外の色から光の色へ段々に明るくする。
   */
  levels?: string[];
  /** 各段の半径（光の半径に対する割合、外から内）。省略時は不揃いに自動 */
  radii?: number[];
  /** 光が 1 つなら作業用キャンバスを使わずに直接塗る（同じ絵で速い）。既定 true */
  direct?: boolean;
  /** 切り口の不揃いさ（半径に対する割合）。既定 0.035 */
  jitter?: number;
  /** はさみの回数（1 周）。既定 26 */
  facets?: number;
  /** 輪が置き直される速さ（fps）。既定 4。0 で置き直さない（揺らぎは大きさだけ） */
  boil?: number;
  seed?: number;
}

/** 段のある切り紙の輪の覆い（平面的な絵柄のため）。 */
export function paperRings(o: PaperRingsOptions = {}): DarknessStyle {
  const steps = Math.max(2, Math.min(4, Math.round(o.steps ?? 3)));
  const color = o.color ?? 'rgba(8, 10, 26, 0.9)';
  const jitter = o.jitter ?? 0.035;
  const facets = o.facets ?? 26;
  const boil = o.boil ?? 4;
  const seed = o.seed ?? 1;
  const R = 100;
  const shapes = new Map<string, PaperPath>();
  const shape = (light: number, level: number, variant: number): PaperPath => {
    const key = `${light}:${level}:${variant}`;
    let p = shapes.get(key);
    if (!p) {
      p = cutPaper(circle(R), {
        seed: hash(seed, light, level, variant),
        facets: facets + level * 2,
        jitter: R * jitter,
      });
      shapes.set(key, p);
    }
    return p;
  };
  const r = rng(hash(seed, 'radii'));
  const radii =
    o.radii ??
    Array.from({ length: steps }, (_, i) => {
      const base = 1 - (i / steps) * 0.78;
      return base * (1 + r.signed() * 0.05);
    });
  const ringMatrix = (s: LitSpot, level: number, variant: number) => {
    const k = (radii[level] ?? 1) * s.radius * (0.85 + 0.15 * Math.min(1, s.intensity));
    const rot = rng(hash(seed, s.index, level, variant))() * Math.PI * 2;
    return { k, rot };
  };
  return {
    // 光が 1 つなら、外の暗さと各段を「輪の間の帯」として直接塗る（作業用キャンバスを使わない。同じ絵）
    drawDirect(ctx, spots, c) {
      if (o.direct === false || spots.length > 1 || typeof DOMMatrix === 'undefined') return false;
      const s = spots[0];
      if (!s) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, c.width, c.height);
        return true;
      }
      const levels = o.levels ?? defaultLevels(color, s.color, steps);
      const variant = boil > 0 ? Math.floor((c.time / 1000) * boil) % 3 : 0;
      const ring = (level: number): Path2D => {
        const { k, rot } = ringMatrix(s, level, variant);
        const m = new DOMMatrix()
          .translateSelf(s.x, s.y)
          .rotateSelf((rot * 180) / Math.PI)
          .scaleSelf(k / R, k / R);
        const p = new Path2D();
        p.addPath(toPath2D(shape(s.index, level, variant)), m);
        return p;
      };
      const rings = Array.from({ length: steps }, (_, i) => ring(i));
      for (let level = -1; level < steps; level++) {
        const band = new Path2D();
        if (level < 0) band.rect(0, 0, c.width, c.height);
        else band.addPath(rings[level] as Path2D);
        if (level + 1 < steps) band.addPath(rings[level + 1] as Path2D);
        ctx.fillStyle = level < 0 ? color : (levels[level] ?? 'rgba(0,0,0,0)');
        ctx.fill(band, 'evenodd');
      }
      return true;
    },
    draw(g, spots, c) {
      const levels = o.levels ?? defaultLevels(color, spots[0]?.color ?? '#ffb060', steps);
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      const variant = boil > 0 ? Math.floor((c.time / 1000) * boil) % 3 : 0;
      // 段ごとに、すべての光を描く（明るい段が後から勝つ）
      for (let level = 0; level < steps; level++) {
        for (const s of spots) {
          const k = (radii[level] ?? 1) * s.radius * (0.85 + 0.15 * Math.min(1, s.intensity));
          const path = shape(s.index, level, variant);
          const rot = rng(hash(seed, s.index, level, variant))() * Math.PI * 2;
          g.save();
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.translate(s.x, s.y);
          g.rotate(rot);
          g.scale(k / R, k / R);
          g.clip(toPath2D(path), 'evenodd');
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, c.width, c.height);
          g.fillStyle = levels[level] ?? 'rgba(0,0,0,0)';
          g.fillRect(0, 0, c.width, c.height);
          g.restore();
        }
      }
    },
  };
}

function defaultLevels(dark: string, warm: string, steps: number): string[] {
  // 外の暗さ → 暖かい透明に近い色へ
  const [r, g, b, a] = rgbaOf(dark);
  const [wr, wg, wb] = rgbaOf(warm);
  return Array.from({ length: steps }, (_, i) => {
    const u = (i + 1) / steps; // 0..1（内側ほど 1）
    const mix = 0.08 + 0.3 * u * u;
    const alpha = a * (1 - u * 0.92);
    return `rgba(${Math.round(r + (wr - r) * mix)}, ${Math.round(g + (wg - g) * mix)}, ${Math.round(b + (wb - b) * mix)}, ${alpha.toFixed(3)})`;
  });
}

const rgbaOf = parseColor;

function hexA(c: string, a: number): string {
  const [r, g, b] = rgbaOf(c);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
