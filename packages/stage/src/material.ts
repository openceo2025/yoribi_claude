// 素材（Material）。紙の形をどう塗るかの、差し替え式の戦略。
//
//   const m: Material = { draw(ctx, path, state) { ... } };
//
// draw が呼ばれるとき、ctx はすでに Node のローカル座標に合わせてあり、
// globalAlpha と globalCompositeOperation も Node の指定どおりになっている。
// draw の前後で描画器が ctx.save() / ctx.restore() するので、ctx の状態は好きに変えてよい。
//
// 標準の 3 つ（flat / hardShadow / torn）と、組み合わせの道具（layered / offset / blended / withGrain）、
// 紙の目（grain）をここに置く。絵柄（WP-03）は、これらを組み合わせるか、Material を自分で書く。

import { tornEdge } from './cut.ts';
import type { Mat } from './math.ts';
import type { Node } from './node.ts';
import type { LightSample } from './light.ts';
import type { PaperPath } from './path.ts';
import { pathBounds } from './path.ts';
import { rng, type Rand } from './random.ts';

export type CanvasLike = HTMLCanvasElement | OffscreenCanvas;
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** 素材の draw に渡される、描いている瞬間の情報と道具。 */
export interface DrawState {
  /** 描いている Node */
  readonly node: Node;
  /** Node の時刻（コマ打ちなら切り下げ後、ms） */
  readonly time: number;
  /** コマ番号。コマ打ちのとき「1 コマごとに少し揺らす」ための seed に使う */
  readonly frame: number;
  /** Node ごとに決まる seed（同じ Scene の同じ Node なら、いつも同じ） */
  readonly seed: number;
  /** ローカル座標 1 単位が、画面の何画素か（線の太さや粒の大きさを画素にそろえるのに使う） */
  readonly pixelScale: number;
  /** いまの ctx の変換（デバイス画素 ← ローカル） */
  readonly deviceMatrix: Readonly<Mat>;
  /** 画面全体の大きさ（デバイス画素） */
  readonly deviceWidth: number;
  readonly deviceHeight: number;
  /**
   * 世界（設計空間）での向き (dx, dy) を、ローカル座標での向きに直す。
   * 「光は左上から」のように、部品が回っても向きを変えたくないもの（影のずれ）に使う。
   */
  worldVectorToLocal(dx: number, dy: number): [number, number];
  /** PaperPath の Path2D（キャッシュ済み） */
  path2d(path: PaperPath): Path2D;
  /** この Node の seed から作る乱数。salt を変えると別の列。 */
  rand(salt?: number | string): Rand;
  /** 新しいキャンバス（オフスクリーン）を作る。 */
  createCanvas(width: number, height: number): CanvasLike;
  /**
   * 使い回しの作業用キャンバス（画面と同じ大きさ、デバイス画素）。鍵ごとに 1 枚。
   * 中身は前の内容が残っているので、使う前に clearRect する。
   */
  scratch(key: string): CanvasLike;
  /** 鍵ごとに一度だけ作って取っておく（粒子のテクスチャ、ちぎった縁の形など）。 */
  memo<T>(key: string, make: () => T): T;
  /**
   * この Node（の原点）から見た光（scene.lights があるとき）。なければ null。
   * 向き (dirX, dirY) は設計空間の向き。ローカルの向きは worldVectorToLocal で直す。
   */
  light(): LightSample | null;
}

export interface Material {
  draw(ctx: CanvasRenderingContext2D, path: PaperPath, state: DrawState): void;
  /**
   * 元の輪郭より外へ何単位はみ出して描くか（影やちぎり縁）。境界の計算と、デバッグ表示に使う。
   */
  readonly pad?: number;
}

/** 関数から素材を作る。 */
export const material = (draw: Material['draw'], pad = 0): Material => ({ draw, pad });

// ---------------------------------------------------------------------------
// 紙の目（粒子）

export interface GrainOptions {
  /** 濃さ 0..1。0.3〜0.6 くらいが目安。 */
  amount: number;
  /** 粒の大きさ（画面の画素）。既定 1 */
  size?: number;
  /** 模様の seed。既定は Node の seed（部品ごとに目の位置が違う） */
  seed?: number;
}

const GRAIN_TEX = 128;

/**
 * 粒子のテクスチャ（明るい地に、細かいざらつきと、ゆるいむら。乗算で重ねる）。
 * 端と端がつながる（繰り返して貼っても継ぎ目が出ない）。
 */
function grainCanvas(state: DrawState, amount: number, seed: number): CanvasLike {
  return state.memo(`grain:${amount}:${seed}`, () => {
    const N = GRAIN_TEX;
    const c = state.createCanvas(N, N);
    const g = c.getContext('2d') as Ctx2D;
    const img = g.createImageData(N, N);
    const r = rng(seed);
    // ゆるいむら：8×8 の格子の値を、周期的に補間する
    const G = 8;
    const cells = Array.from({ length: G * G }, () => r());
    const cell = (i: number, j: number) => cells[((j + G) % G) * G + ((i + G) % G)] ?? 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * G;
        const fy = (y / N) * G;
        const i = Math.floor(fx);
        const j = Math.floor(fy);
        const u = fx - i;
        const v = fy - j;
        const mott =
          cell(i, j) * (1 - u) * (1 - v) +
          cell(i + 1, j) * u * (1 - v) +
          cell(i, j + 1) * (1 - u) * v +
          cell(i + 1, j + 1) * u * v;
        const fine = r();
        const speck = r() < 0.015 ? 0.8 : 0;
        const dark = amount * (fine * 55 + mott * 45 + speck * 90);
        const k = (y * N + x) * 4;
        img.data[k] = 255 - dark;
        img.data[k + 1] = 255 - dark * 1.04;
        img.data[k + 2] = 255 - dark * 1.12;
        img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  });
}

/**
 * 紙の目を、輪郭の内側に乗算で重ねる。素材の draw の最後に呼ぶ。
 * 粒はローカル座標に固定される（紙が回れば目も一緒に回る）。
 */
export function applyGrain(
  ctx: CanvasRenderingContext2D,
  path: PaperPath,
  state: DrawState,
  opts: GrainOptions,
): void {
  if (opts.amount <= 0) return;
  const seed = opts.seed ?? state.seed;
  const tex = grainCanvas(state, Math.round(opts.amount * 100) / 100, seed % 8);
  const pattern = ctx.createPattern(tex, 'repeat');
  if (!pattern) return;
  const s = (opts.size ?? 1) / Math.max(1e-6, state.pixelScale);
  const r = rng(seed);
  pattern.setTransform(new DOMMatrix([s, 0, 0, s, r() * GRAIN_TEX * s, r() * GRAIN_TEX * s]));
  const b = pathBounds(path);
  ctx.save();
  ctx.clip(state.path2d(path), 'evenodd');
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = pattern;
  ctx.fillRect(b.x - 2, b.y - 2, b.width + 4, b.height + 4);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 標準の 3 素材

export interface FlatOptions {
  fill: string | CanvasGradient | CanvasPattern;
  grain?: GrainOptions;
}

/** 塗りだけ。 */
export function flat(o: FlatOptions): Material {
  return {
    draw(ctx, path, state) {
      ctx.fillStyle = o.fill;
      ctx.fill(state.path2d(path), 'evenodd');
      if (o.grain) applyGrain(ctx, path, state, o.grain);
    },
  };
}

export interface HardShadowOptions {
  fill: string | CanvasGradient | CanvasPattern;
  /** 影の色。不透明な色を推す（ぼかさない、硬い影） */
  shadow: string;
  /** 影のずれ（設計空間の単位、世界の向き）。部品が回っても影の向きは変わらない。既定 (6, 8) */
  dx?: number;
  dy?: number;
  grain?: GrainOptions;
}

/** 塗り＋ずらした硬い影（ぼかさない）。重なりを見せる切り絵向け。 */
export function hardShadow(o: HardShadowOptions): Material {
  const dx = o.dx ?? 6;
  const dy = o.dy ?? 8;
  return {
    pad: Math.hypot(dx, dy),
    draw(ctx, path, state) {
      const p = state.path2d(path);
      const [lx, ly] = state.worldVectorToLocal(dx, dy);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.fillStyle = o.shadow;
      ctx.fill(p, 'evenodd');
      ctx.restore();
      ctx.fillStyle = o.fill;
      ctx.fill(p, 'evenodd');
      if (o.grain) applyGrain(ctx, path, state, o.grain);
    },
  };
}

export interface TornMaterialOptions {
  fill: string | CanvasGradient | CanvasPattern;
  /** ちぎり縁（紙の白い芯）の色 */
  edge: string;
  /** 縁の不規則さ（設計空間の単位）。既定 5 */
  roughness?: number;
  /** 縁の幅（元の輪郭から外へ）。既定 roughness */
  width?: number;
  grain?: GrainOptions;
}

/** 塗り＋ちぎり縁。色の部分もわずかに波打ち、外側に白い芯がのぞく。 */
export function torn(o: TornMaterialOptions): Material {
  const rough = o.roughness ?? 5;
  const width = o.width ?? rough;
  return {
    pad: width + rough,
    draw(ctx, path, state) {
      const key = `torn:${rough}:${width}:${state.seed}`;
      const shapes = tornCache(path, key, () => ({
        rim: tornEdge(path, { seed: state.seed, roughness: rough, offset: width }),
        body: tornEdge(path, { seed: state.seed + 1, roughness: rough * 0.45, offset: 0 }),
      }));
      ctx.fillStyle = o.edge;
      ctx.fill(state.path2d(shapes.rim), 'evenodd');
      ctx.fillStyle = o.fill;
      ctx.fill(state.path2d(shapes.body), 'evenodd');
      // 縁は色の部分を含む一回り大きな形なので、目は縁の形に一度だけかける
      if (o.grain) applyGrain(ctx, shapes.rim, state, o.grain);
    },
  };
}

const tornShapes = new WeakMap<PaperPath, Map<string, { rim: PaperPath; body: PaperPath }>>();
function tornCache(
  path: PaperPath,
  key: string,
  make: () => { rim: PaperPath; body: PaperPath },
): { rim: PaperPath; body: PaperPath } {
  let m = tornShapes.get(path);
  if (!m) tornShapes.set(path, (m = new Map()));
  let v = m.get(key);
  if (!v) m.set(key, (v = make()));
  return v;
}

/** 輪郭ごとに、派生した形を一度だけ作って取っておく（自作の素材から使う）。 */
export function derived<T>(path: PaperPath, key: string, make: () => T): T {
  let m = derivedCache.get(path);
  if (!m) derivedCache.set(path, (m = new Map()));
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}
const derivedCache = new WeakMap<PaperPath, Map<string, unknown>>();

// ---------------------------------------------------------------------------
// 組み合わせの道具

/** 素材を順に重ねて描く（先に渡したものが奥）。 */
export function layered(...materials: Material[]): Material {
  return {
    pad: Math.max(0, ...materials.map((m) => m.pad ?? 0)),
    draw(ctx, path, state) {
      for (const m of materials) {
        ctx.save();
        m.draw(ctx, path, state);
        ctx.restore();
      }
    },
  };
}

/**
 * ずらして描く。版ずれや、色の重ね刷りに。
 * world が true なら (dx, dy) は世界の向き（部品が回ってもずれの向きは変わらない）。
 */
export function offset(
  m: Material,
  dx: number,
  dy: number,
  opts: { world?: boolean } = {},
): Material {
  return {
    pad: (m.pad ?? 0) + Math.hypot(dx, dy),
    draw(ctx, path, state) {
      const [lx, ly] = opts.world ? state.worldVectorToLocal(dx, dy) : [dx, dy];
      ctx.translate(lx, ly);
      m.draw(ctx, path, state);
    },
  };
}

/** 合成モードと不透明度を変えて描く（multiply で色を掛け合わせる、など）。 */
export function blended(m: Material, mode: GlobalCompositeOperation, alpha = 1): Material {
  return {
    ...(m.pad === undefined ? {} : { pad: m.pad }),
    draw(ctx, path, state) {
      ctx.globalCompositeOperation = mode;
      ctx.globalAlpha *= alpha;
      m.draw(ctx, path, state);
    },
  };
}

/** どの素材にも、あとから紙の目を足す。 */
export function withGrain(m: Material, grain: GrainOptions): Material {
  return {
    ...(m.pad === undefined ? {} : { pad: m.pad }),
    draw(ctx, path, state) {
      ctx.save();
      m.draw(ctx, path, state);
      ctx.restore();
      applyGrain(ctx, path, state, grain);
    },
  };
}
