// 刷り色（インク）と、刷りの素材。
//
// 案 C「版画の絵本」の約束：
// - 刷り色は 5 色（山吹・朱・藍・桃・葡萄墨）と、紙の生成り。ほかの色は、刷り色の掛け合わせ（乗算）と、
//   刷りの濃さ（インクの量＝不透明度）だけで作る。
// - 版ごとに、決まった向きへ少しずれて刷られる（版ずれ）。同じ版のものは、画面のどこでも同じ向きにずれる。
// - インクは紙に載りきらない：刷りむら（ゆるい濃淡と、ローラーの横すじ）と、インクの載らない小さな白い点。
//   この模様は端と端がつながる 1 枚（継ぎ目が出ない）を、部品ごとにずらして貼る。
// - 影・紙の厚み・ちぎり縁は使わない。重なりは色の掛け合わせで見せる。

import {
  derived,
  material,
  pathBounds,
  rng,
  hash,
  type DrawState,
  type Material,
  type PaperPath,
} from '@yoribi/stage';

/** 紙（生成り）。インクの載らない所の色。 */
export const PAPER = '#f6ecd6';

/** 刷り色（5 色）。 */
export const INKS = {
  /** 山吹 */
  Y: '#f2b33d',
  /** 朱 */
  R: '#e25b3c',
  /** 藍 */
  B: '#2f6f8e',
  /** 桃 */
  K: '#f2a58c',
  /** 葡萄墨（いちばん濃い版） */
  N: '#4d2f4b',
} as const;

export type InkName = keyof typeof INKS;
export const INK_NAMES = Object.keys(INKS) as InkName[];

/** 版ずれ（設計空間の単位、世界の向き）。版ごとに一定。 */
export const PLATE: Record<InkName, readonly [number, number]> = {
  Y: [-6, 4],
  R: [6, -3],
  B: [-4, -6],
  K: [5, 6],
  N: [1, -1],
};

/** 刷りの 1 版ぶん。 */
export interface InkLayer {
  ink: InkName;
  /** 刷りの濃さ 0..1（インクの量）。既定 1 */
  a?: number;
  /** 柄（縞、水玉など）。なければ形いっぱいに刷る */
  pattern?: Pattern;
}

export type Pattern =
  | { kind: 'stripesH'; spacing: number; width: number; phase?: number }
  | { kind: 'stripesV'; spacing: number; width: number; phase?: number }
  | { kind: 'dots'; spacing: number; r: number }
  | { kind: 'diag'; spacing: number; width: number }
  | { kind: 'zigzag'; y: number; height: number; teeth: number; width: number }
  /** 形の上下の割合 from..to の帯（0 が上端、1 が下端） */
  | { kind: 'band'; from: number; to: number }
  /** 縦の割合 from..to の帯の外側（袖口の手など）。from より下だけ */
  | { kind: 'below'; y: number }
  /** 円（ほお、模様）を形の中の決まった位置に */
  | { kind: 'spots'; points: readonly (readonly [number, number, number, number])[] };

export interface PrintOptions {
  /**
   * 刷る前に、形の下へ紙の色を敷く（destination-over）。オフスクリーンに描く層（isolate）の中で使うと、
   * 形の後ろの景色を抜いて（白抜き）、形の中の白い点が紙の色になる。
   */
  base?: boolean | 'over';
  /** 版ずれの強さ（倍率）。既定 1 */
  misreg?: number;
  /** 刷りむらと白い点の強さ（0..1.5）。既定 1 */
  grain?: number;
}

// ---------------------------------------------------------------------------
// インクの模様（1 枚。端と端がつながる）

const TILE = 384;
/** 模様の 1 画素が、画面の何画素か（白い点がスマホの大きさで見えるように） */
const TEXEL = 1.5;

function periodicNoise(seed: number, cellsX: number, cellsY: number) {
  const r = rng(seed);
  const v = Array.from({ length: cellsX * cellsY }, () => r());
  const at = (i: number, j: number) =>
    v[(((j % cellsY) + cellsY) % cellsY) * cellsX + (((i % cellsX) + cellsX) % cellsX)] ?? 0;
  return (x: number, y: number) => {
    const fx = (x / TILE) * cellsX;
    const fy = (y / TILE) * cellsY;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    let u = fx - i;
    let w = fy - j;
    u = u * u * (3 - 2 * u);
    w = w * w * (3 - 2 * w);
    return (
      at(i, j) * (1 - u) * (1 - w) +
      at(i + 1, j) * u * (1 - w) +
      at(i, j + 1) * (1 - u) * w +
      at(i + 1, j + 1) * u * w
    );
  };
}

/**
 * インクの載り方（アルファの模様）。1 は全部載る、0 は紙が出る。
 * grain は 0..1.5。純関数（seed と grain だけで決まる）。試験から読めるように export する。
 */
export function inkMask(grain: number, seed = 7): Uint8ClampedArray {
  const N = TILE;
  const out = new Uint8ClampedArray(N * N);
  const big = periodicNoise(seed, 3, 3);
  const mid = periodicNoise(seed + 1, 12, 12);
  const streak = periodicNoise(seed + 2, 2, 40); // ローラーの横すじ
  const dry = periodicNoise(seed + 3, 6, 6); // かすれやすい所
  const r = rng(seed + 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const a =
        1 - grain * (0.08 * big(x, y) + 0.06 * mid(x, y) + 0.07 * streak(x, y) + 0.14 * r() * r());
      out[y * N + x] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  }
  // インクの載らない白い点（かすれやすい所に多い）。縁はやわらかく、真ん中も少しだけ残る。
  // 端は反対側へ回り込む（継ぎ目が出ない）
  const count = Math.round(420 * grain);
  for (let k = 0; k < count; k++) {
    const cx = r() * N;
    const cy = r() * N;
    const d = dry(cx, cy);
    if (r() > d * d * 2.4) continue;
    const rad = 0.9 + r() * r() * 2.0;
    const keep = 0.3 + r() * 0.35; // 真ん中に残るインク
    const R = Math.ceil(rad + 1);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const dist = Math.hypot(dx + (cx % 1) - 0.5, dy + (cy % 1) - 0.5);
        if (dist > rad + 0.8) continue;
        const edge = Math.min(1, Math.max(0, rad + 0.8 - dist) / 1.6); // 1 で真ん中
        const px = (((Math.floor(cx) + dx) % N) + N) % N;
        const py = (((Math.floor(cy) + dy) % N) + N) % N;
        const i = py * N + px;
        const cur = (out[i] ?? 255) / 255;
        const a = cur * (1 - edge * (1 - keep));
        out[i] = Math.round(a * 255);
      }
    }
  }
  return out;
}

function inkTile(s: DrawState, ink: string, grain: number): CanvasImageSource {
  const mask = s.memo(`c-inkmask:${grain}`, () => inkMask(grain));
  return s.memo(`c-inktile:${ink}:${grain}`, () => {
    const c = s.createCanvas(TILE, TILE);
    const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
    const img = g.createImageData(TILE, TILE);
    const n = parseInt(ink.slice(1), 16);
    const cr = (n >> 16) & 255;
    const cg = (n >> 8) & 255;
    const cb = n & 255;
    for (let i = 0; i < TILE * TILE; i++) {
      img.data[i * 4] = cr;
      img.data[i * 4 + 1] = cg;
      img.data[i * 4 + 2] = cb;
      img.data[i * 4 + 3] = mask[i] ?? 255;
    }
    g.putImageData(img, 0, 0);
    return c as CanvasImageSource;
  });
}

/** 刷り色 1 版の塗り（模様つき）。部品ごとに模様の位置をずらす。 */
export function inkFill(
  ctx: CanvasRenderingContext2D,
  s: DrawState,
  ink: InkName | string,
  grain = 1,
  salt = 0,
): CanvasPattern | string {
  const color = ink in INKS ? INKS[ink as InkName] : ink;
  if (grain <= 0) return color;
  const tile = inkTile(s, color, Math.round(grain * 10) / 10);
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return color;
  const k = TEXEL / s.pixelScale;
  const r = rng(hash(s.seed, salt, 'tex'));
  pat.setTransform(new DOMMatrix([k, 0, 0, k, r() * TILE * k, r() * TILE * k]));
  return pat;
}

/**
 * 白い点だけの模様（紙の色。インクの載らない所）。写真など、インク以外のものの上に重ねて
 * 「刷られた」調子に寄せる。
 */
export function speckFill(
  ctx: CanvasRenderingContext2D,
  s: DrawState,
  color = PAPER,
  salt = 0,
): CanvasPattern | null {
  const mask = s.memo('c-inkmask:1', () => inkMask(1));
  const tile = s.memo(`c-specktile:${color}`, () => {
    const c = s.createCanvas(TILE, TILE);
    const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
    const img = g.createImageData(TILE, TILE);
    const n = parseInt(color.slice(1), 16);
    for (let i = 0; i < TILE * TILE; i++) {
      const m = mask[i] ?? 255;
      img.data[i * 4] = (n >> 16) & 255;
      img.data[i * 4 + 1] = (n >> 8) & 255;
      img.data[i * 4 + 2] = n & 255;
      img.data[i * 4 + 3] = m < 200 ? 255 - m : Math.max(0, (232 - m) * 3);
    }
    g.putImageData(img, 0, 0);
    return c as CanvasImageSource;
  });
  const pat = ctx.createPattern(tile, 'repeat');
  if (!pat) return null;
  const k = TEXEL / s.pixelScale;
  const r = rng(hash(s.seed, salt, 'speck'));
  pat.setTransform(new DOMMatrix([k, 0, 0, k, r() * TILE * k, r() * TILE * k]));
  return pat;
}

// ---------------------------------------------------------------------------
// 柄

function patternPath(path: PaperPath, p: Pattern): Path2D {
  return derived(path, `c-pattern:${JSON.stringify(p)}`, () => {
    const b = pathBounds(path);
    const out = new Path2D();
    const x0 = b.x - 20;
    const x1 = b.x + b.width + 20;
    const y0 = b.y - 20;
    const y1 = b.y + b.height + 20;
    switch (p.kind) {
      case 'stripesH': {
        for (let y = b.y + (p.phase ?? 0); y < y1; y += p.spacing)
          out.rect(x0, y, x1 - x0, p.width);
        break;
      }
      case 'stripesV': {
        const cx = b.x + b.width / 2 + (p.phase ?? 0);
        for (let x = cx - Math.ceil((cx - x0) / p.spacing) * p.spacing; x < x1; x += p.spacing)
          out.rect(x - p.width / 2, y0, p.width, y1 - y0);
        break;
      }
      case 'dots': {
        const sp = p.spacing;
        let row = 0;
        for (let y = b.y + sp * 0.5; y < y1; y += sp * 0.87, row++) {
          for (let x = b.x + (row % 2 ? sp * 0.5 : 0); x < x1; x += sp) {
            out.moveTo(x + p.r, y);
            out.arc(x, y, p.r, 0, Math.PI * 2);
          }
        }
        break;
      }
      case 'zigzag': {
        const y = b.y + b.height * p.y;
        const step = (x1 - x0) / p.teeth;
        out.moveTo(x0, y);
        for (let i = 0; i <= p.teeth; i++) {
          out.lineTo(x0 + step * (i + 0.5), y + (i % 2 ? 0 : p.height));
        }
        out.lineTo(x1, y + p.width);
        for (let i = p.teeth; i >= 0; i--) {
          out.lineTo(x0 + step * (i + 0.5), y + p.width + (i % 2 ? 0 : p.height));
        }
        out.closePath();
        break;
      }
      case 'diag': {
        const span = x1 - x0 + (y1 - y0);
        for (let d = -span; d < span; d += p.spacing) {
          out.moveTo(x0 + d, y0);
          out.lineTo(x0 + d + p.width, y0);
          out.lineTo(x0 + d + p.width + (y1 - y0), y1);
          out.lineTo(x0 + d + (y1 - y0), y1);
          out.closePath();
        }
        break;
      }
      case 'band': {
        out.rect(x0, b.y + b.height * p.from, x1 - x0, b.height * (p.to - p.from));
        break;
      }
      case 'below': {
        out.rect(x0, p.y, x1 - x0, y1 - p.y);
        break;
      }
      case 'spots': {
        for (const [x, y, rx, ry] of p.points) {
          out.moveTo(x + rx, y);
          out.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        }
        break;
      }
    }
    return out;
  });
}

// ---------------------------------------------------------------------------
// 素材

/** 1 版を刷る（版ずれ・柄・刷りむらつき）。ctx の状態は呼ぶ側で save/restore する。 */
export function printLayer(
  ctx: CanvasRenderingContext2D,
  path: PaperPath,
  s: DrawState,
  L: InkLayer,
  o: PrintOptions = {},
  salt = 0,
): void {
  const p = s.path2d(path);
  const [ox, oy] = PLATE[L.ink];
  const m = o.misreg ?? 1;
  const [lx, ly] = s.worldVectorToLocal(ox * m, oy * m);
  ctx.translate(lx, ly);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha *= L.a ?? 1;
  ctx.fillStyle = inkFill(ctx, s, L.ink, o.grain ?? 1, salt);
  if (L.pattern) {
    ctx.clip(p, 'evenodd');
    ctx.fill(patternPath(path, L.pattern));
  } else {
    ctx.fill(p, 'evenodd');
  }
}

/** 刷りの素材：版を順に掛け合わせて刷る。 */
export function print(layers: readonly InkLayer[], o: PrintOptions = {}): Material {
  const pad = 10 * (o.misreg ?? 1);
  return material((ctx, path, s) => {
    if (o.base) {
      ctx.save();
      ctx.globalCompositeOperation = o.base === 'over' ? 'source-over' : 'destination-over';
      ctx.fillStyle = PAPER;
      ctx.fill(s.path2d(path), 'evenodd');
      ctx.restore();
    }
    layers.forEach((L, i) => {
      ctx.save();
      printLayer(ctx, path, s, L, o, i);
      ctx.restore();
    });
  }, pad);
}

/** 紙の色で抜く（白抜きの線や泡）。インクではなく、紙が見えている所。 */
export function paperCut(color = PAPER): Material {
  return material((ctx, path, s) => {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = color;
    ctx.fill(s.path2d(path), 'evenodd');
  });
}

/** 掛け合わせの結果の色（乗算と濃さ）。色の表と試験に使う。 */
export function mixInks(layers: readonly { ink: InkName; a?: number }[], base = PAPER): string {
  const n = parseInt(base.slice(1), 16);
  let c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  for (const L of layers) {
    const m = parseInt(INKS[L.ink].slice(1), 16);
    const k = [(m >> 16) & 255, (m >> 8) & 255, m & 255];
    const a = L.a ?? 1;
    c = c.map((v, i) => v * (1 - a) + ((v * (k[i] ?? 255)) / 255) * a);
  }
  return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}
