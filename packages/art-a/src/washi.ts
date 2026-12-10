// ちぎった和紙の素材。
//
// 1 枚の紙 = 白っぽい繊維の縁（不規則で、ところどころ太い。外へ毛羽が出る）
//          + 色の紙（縁もちぎれて揺らぐ）
//          + 紙の中のむら（やわらかい斑）と、漉きこまれた長い繊維。
//
// 継ぎ目が見えないよう、模様は繰り返しの絵（パターン）を使わず、紙 1 枚ごとに
// 乱数で描く。重いので、紙 1 枚ぶんを画素の細かさごとに一度だけオフスクリーンへ描き、
// 次からはその画像を置く（同じ seed・同じ形なら同じ画像）。

import {
  material,
  pathBounds,
  rng,
  signedArea,
  tornEdge,
  type DrawState,
  type LightSample,
  type Material,
  type PaperPath,
} from '@yoribi/stage';
import { WASHI, darken, lighten, mix } from './palette.ts';

export interface WashiOptions {
  fill: string;
  /** 繊維の縁の色。既定は生成りの白 */
  fiber?: string;
  /** 縁の不規則さ（単位）。既定は形の大きさから */
  rough?: number;
  /** 縁の幅の平均（単位）。既定は rough * 0.8 */
  rim?: number;
  /** むらの濃さ 0..1。既定 1 */
  mottle?: number;
  /** 漉きこまれた繊維の多さ 0..1。既定 1 */
  fibers?: number;
  /** 模様の seed（既定は Node の seed） */
  seed?: number;
  /** 縁を描かない（写真の窓の中などに） */
  noRim?: boolean;
  /** 夜：光の側を明るい紙で重ねる */
  lit?: { color: string; read: (s: DrawState) => LightSample | null; strength?: number };
}

interface Sheet {
  canvas: CanvasImageSource;
  x: number;
  y: number;
  w: number;
  h: number;
  rim: PaperPath;
  body: PaperPath;
}

/** 形ごと・設定ごと・細かさごとの画像 */
const sheets = new WeakMap<PaperPath, Map<string, Sheet>>();
/** 形ごとの、ちぎった縁と色の紙の輪郭 */
const edges = new WeakMap<
  PaperPath,
  Map<string, { rim: PaperPath; body: PaperPath; feather: PaperPath }>
>();

function sizeOf(path: PaperPath): number {
  const b = pathBounds(path);
  return Math.min(b.width, b.height);
}

export function defaultRough(path: PaperPath): number {
  const s = sizeOf(path);
  return Math.max(3.5, Math.min(14, s * 0.06));
}

function edgesOf(path: PaperPath, seed: number, rough: number, rim: number) {
  const key = `${seed}:${rough}:${rim}`;
  let m = edges.get(path);
  if (!m) edges.set(path, (m = new Map()));
  let e = m.get(key);
  if (!e) {
    e = {
      // 縁の白は場所ごとに太さが大きく変わる（途切れる所、太くけば立つ所）
      rim: tornEdge(path, { seed, roughness: rough * 1.7, offset: rim * 0.75 }),
      feather: tornEdge(path, { seed: seed + 7, roughness: rough * 1.9, offset: rim * 1.2 }),
      body: tornEdge(path, { seed: seed + 3, roughness: rough * 0.75, offset: -rim * 0.05 }),
    };
    m.set(key, e);
  }
  return e;
}

/** ちぎった縁と、色の紙の輪郭（光の重ねや、当たり判定に）。 */
export function washiEdges(path: PaperPath, o: WashiOptions, seed: number) {
  const rough = o.rough ?? defaultRough(path);
  const rim = o.rim ?? rough * 0.8;
  return edgesOf(path, seed, rough, rim);
}

function bucketOf(ps: number): number {
  return Math.min(3, Math.max(0.25, Math.ceil(ps * 4 - 0.05) / 4));
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function tracePath(g: Ctx, path: PaperPath) {
  g.beginPath();
  for (const c of path.contours) {
    if (c.length < 6) continue;
    g.moveTo(c[0] as number, c[1] as number);
    for (let i = 2; i < c.length; i += 2) g.lineTo(c[i] as number, c[i + 1] as number);
    g.closePath();
  }
}

function renderSheet(
  path: PaperPath,
  o: WashiOptions,
  seed: number,
  k: number,
  s: DrawState,
): Sheet {
  const rough = o.rough ?? defaultRough(path);
  const rimW = o.rim ?? rough * 0.8;
  const e = edgesOf(path, seed, rough, rimW);
  const fb = pathBounds(o.noRim ? e.body : e.feather);
  const pad = rough * 2 + 4;
  const x = fb.x - pad;
  const y = fb.y - pad;
  const w = fb.width + pad * 2;
  const h = fb.height + pad * 2;
  const cw = Math.max(1, Math.ceil(w * k));
  const ch = Math.max(1, Math.ceil(h * k));
  const canvas = s.createCanvas(cw, ch);
  const g = canvas.getContext('2d') as Ctx;
  g.scale(k, k);
  g.translate(-x, -y);
  const r = rng(seed * 7 + 13);
  const fiber = o.fiber ?? WASHI.fiber;

  if (!o.noRim) {
    // 毛羽（外のふわっとした繊維）
    g.globalAlpha = 0.22;
    g.fillStyle = fiber;
    tracePath(g, e.feather);
    g.fill('evenodd');
    // 縁の白（ところどころ太い）
    g.globalAlpha = 0.88;
    tracePath(g, e.rim);
    g.fill('evenodd');
    // 外へ出る毛（短い繊維）
    g.globalAlpha = 0.7;
    g.strokeStyle = fiber;
    g.lineCap = 'round';
    for (const c of e.rim.contours) {
      const n = c.length / 2;
      const orient = signedArea(c) >= 0 ? 1 : -1;
      let i = Math.floor(r() * 6);
      while (i < n) {
        const ax = c[i * 2] as number;
        const ay = c[i * 2 + 1] as number;
        const j = (i + 1) % n;
        const bx = c[j * 2] as number;
        const by = c[j * 2 + 1] as number;
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (orient * dy) / len;
        const ny = (orient * -dx) / len;
        const L = rough * (0.4 + r() * 1.1);
        const bend = r.signed() * 0.8;
        g.lineWidth = Math.max(0.6, rough * (0.08 + r() * 0.12));
        g.beginPath();
        g.moveTo(ax - nx * 1, ay - ny * 1);
        g.quadraticCurveTo(
          ax + nx * L * 0.5 + (dx / len) * L * bend,
          ay + ny * L * 0.5 + (dy / len) * L * bend,
          ax + nx * L + (dx / len) * L * bend * 0.6,
          ay + ny * L + (dy / len) * L * bend * 0.6,
        );
        g.stroke();
        i += 2 + Math.floor(r() * 7);
      }
    }
    g.globalAlpha = 1;
  }

  // 色の紙
  g.save();
  tracePath(g, e.body);
  g.clip('evenodd');
  g.fillStyle = o.fill;
  g.fillRect(x, y, w, h);

  const b = pathBounds(e.body);
  const size = Math.min(b.width, b.height);
  const area = b.width * b.height;
  // むら（やわらかい斑。明るいものと暗いもの）
  const mottle = o.mottle ?? 1;
  if (mottle > 0) {
    const n = Math.min(260, Math.max(6, Math.round(area / 5200)));
    const light = lighten(o.fill, 0.22);
    const dark = darken(o.fill, 0.1);
    for (let i = 0; i < n; i++) {
      const cx = b.x + r() * b.width;
      const cy = b.y + r() * b.height;
      const rad = Math.max(10, size * (0.08 + r() * 0.28));
      const c = r() < 0.55 ? light : dark;
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, withAlpha(c, (0.1 + r() * 0.12) * mottle));
      grad.addColorStop(1, withAlpha(c, 0));
      g.fillStyle = grad;
      g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
  }
  // 漉きこまれた繊維（細く長い、明るい筋）
  const fibers = o.fibers ?? 1;
  if (fibers > 0) {
    const n = Math.min(900, Math.max(4, Math.round((area / 1400) * fibers)));
    g.strokeStyle = mix(o.fill, '#ffffff', 0.55);
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const cx = b.x + r() * b.width;
      const cy = b.y + r() * b.height;
      const L = 8 + r() * 34;
      const a = r() * Math.PI * 2;
      const bend = r.signed() * L * 0.5;
      g.globalAlpha = 0.18 + r() * 0.3;
      g.lineWidth = 0.6 + r() * 0.9;
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(
        cx + Math.cos(a) * L * 0.5 - Math.sin(a) * bend,
        cy + Math.sin(a) * L * 0.5 + Math.cos(a) * bend,
        cx + Math.cos(a) * L,
        cy + Math.sin(a) * L,
      );
      g.stroke();
    }
    // ごく小さな粒（漉きむらの点）
    const dots = Math.min(500, Math.round(area / 2600));
    g.fillStyle = darken(o.fill, 0.18);
    for (let i = 0; i < dots; i++) {
      g.globalAlpha = 0.12 + r() * 0.18;
      const rr = 0.6 + r() * 1.2;
      g.beginPath();
      g.arc(b.x + r() * b.width, b.y + r() * b.height, rr, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  g.restore();
  return { canvas, x, y, w, h, rim: e.rim, body: e.body };
}

function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}

function optsKey(o: WashiOptions): string {
  return [
    o.fill,
    o.fiber ?? '',
    o.rough ?? '',
    o.rim ?? '',
    o.mottle ?? '',
    o.fibers ?? '',
    o.noRim ? 1 : 0,
  ].join('|');
}

/** 1 枚の紙の画像（なければ作る）。 */
export function sheetFor(path: PaperPath, o: WashiOptions, s: DrawState): Sheet {
  const seed = o.seed ?? s.seed;
  const k = bucketOf(s.pixelScale);
  const key = `${optsKey(o)}:${seed}:${k}`;
  let m = sheets.get(path);
  if (!m) sheets.set(path, (m = new Map()));
  let sh = m.get(key);
  if (!sh) {
    // 同じ形の古い細かさの画像は捨てる（拡大率が変わったとき）
    for (const [kk] of m) if (kk.startsWith(`${optsKey(o)}:${seed}:`)) m.delete(kk);
    sh = renderSheet(path, o, seed, k, s);
    m.set(key, sh);
  }
  return sh;
}

/** ちぎった和紙。 */
export function washi(o: WashiOptions): Material {
  return material(
    (ctx, path, s) => {
      const sh = sheetFor(path, o, s);
      ctx.drawImage(sh.canvas, sh.x, sh.y, sh.w, sh.h);
      if (o.lit) drawLit(ctx, sh, o.lit, s);
    },
    (o.rough ?? 10) * 3.5,
  );
}

function drawLit(
  ctx: CanvasRenderingContext2D,
  sh: Sheet,
  lit: NonNullable<WashiOptions['lit']>,
  s: DrawState,
) {
  const l = lit.read(s);
  if (!l || l.intensity <= 0.02) return;
  const [dx, dy] = s.worldVectorToLocal(l.dirX, l.dirY);
  const len = Math.hypot(dx, dy) || 1;
  const b = pathBounds(sh.body);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const shift = Math.min(b.width, b.height) * 0.1;
  ctx.save();
  ctx.clip(s.path2d(sh.rim), 'evenodd');
  ctx.globalAlpha *= Math.min(0.6, l.intensity * (lit.strength ?? 0.9));
  // 色を消さないよう、明るい紙を「スクリーン」で重ねる
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = lit.color;
  ctx.translate(cx + (dx / len) * shift, cy + (dy / len) * shift);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillRect(0, -4000, 4000, 8000);
  ctx.restore();
}
