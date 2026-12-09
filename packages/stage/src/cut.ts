// 紙を切る。
//
// cutPaper … はさみで切ったような、わずかに不揃いな多角形。
// tornEdge … ちぎった紙の縁（元の輪郭のまわりの、不規則な輪郭）。
//
// どちらも同じ seed なら必ず同じ形を返す（Math.random を使わない）。

import {
  contourLength,
  paperPath,
  parseSvgPath,
  signedArea,
  type Contour,
  type PaperPath,
} from './path.ts';
import { noise1, rng } from './random.ts';

// ---------------------------------------------------------------------------
// 元の形（プリミティブ）

export type Primitive =
  | { kind: 'circle'; r: number; cx?: number; cy?: number }
  | { kind: 'ellipse'; rx: number; ry: number; cx?: number; cy?: number }
  /** 中心 (cx, cy) の、幅 w・高さ h・角の半径 r の四角 */
  | { kind: 'roundRect'; w: number; h: number; r?: number; cx?: number; cy?: number }
  /** 平らな点の配列 [x0, y0, x1, y1, ...]。各頂点は角として残る。 */
  | { kind: 'polygon'; points: readonly number[] }
  | { kind: 'svg'; d: string }
  | { kind: 'path'; path: PaperPath };

export const circle = (r: number, cx = 0, cy = 0): Primitive => ({ kind: 'circle', r, cx, cy });
export const ellipse = (rx: number, ry: number, cx = 0, cy = 0): Primitive => ({
  kind: 'ellipse',
  rx,
  ry,
  cx,
  cy,
});
export const roundRect = (w: number, h: number, r = 0, cx = 0, cy = 0): Primitive => ({
  kind: 'roundRect',
  w,
  h,
  r,
  cx,
  cy,
});
export const polygon = (points: readonly number[]): Primitive => ({ kind: 'polygon', points });
export const svg = (d: string): Primitive => ({ kind: 'svg', d });

type Input = Primitive | string | PaperPath;

const toPrimitive = (p: Input): Primitive =>
  typeof p === 'string' ? svg(p) : 'contours' in p ? { kind: 'path', path: p } : p;

/** 細かい折れ線と、角として残す頂点。 */
interface Dense {
  pts: number[];
  corners: Set<number>;
}

const CURVE_STEP = 1.5;

function densify(p: Primitive): Dense[] {
  switch (p.kind) {
    case 'circle':
      return [ellipsePts(p.r, p.r, p.cx ?? 0, p.cy ?? 0)];
    case 'ellipse':
      return [ellipsePts(p.rx, p.ry, p.cx ?? 0, p.cy ?? 0)];
    case 'roundRect':
      return [roundRectPts(p.w, p.h, p.r ?? 0, p.cx ?? 0, p.cy ?? 0)];
    case 'polygon': {
      const pts = dedupe([...p.points]);
      return [{ pts, corners: new Set(range(pts.length / 2)) }];
    }
    case 'svg':
      return parseSvgPath(p.d, CURVE_STEP).contours.map(detectCorners);
    case 'path':
      return p.path.contours.map(detectCorners);
  }
}

function ellipsePts(rx: number, ry: number, cx: number, cy: number): Dense {
  const n = Math.max(24, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / CURVE_STEP));
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    pts.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  return { pts, corners: new Set() };
}

function roundRectPts(w: number, h: number, r: number, cx: number, cy: number): Dense {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const x1 = cx + w / 2;
  const y1 = cy + h / 2;
  if (r < 0.5) {
    return { pts: [x0, y0, x1, y0, x1, y1, x0, y1], corners: new Set([0, 1, 2, 3]) };
  }
  const pts: number[] = [];
  const n = Math.max(4, Math.ceil((Math.PI * r) / 2 / CURVE_STEP));
  const arc = (ax: number, ay: number, start: number) => {
    for (let i = 0; i <= n; i++) {
      const a = start + (i / n) * (Math.PI / 2);
      pts.push(ax + Math.cos(a) * r, ay + Math.sin(a) * r);
    }
  };
  arc(x1 - r, y0 + r, -Math.PI / 2);
  arc(x1 - r, y1 - r, 0);
  arc(x0 + r, y1 - r, Math.PI / 2);
  arc(x0 + r, y0 + r, Math.PI);
  return { pts: dedupe(pts), corners: new Set() };
}

/** 折れ線のうち、曲がり方が大きい頂点を角とみなす。 */
function detectCorners(c: Contour): Dense {
  const pts = dedupe([...c]);
  const n = pts.length / 2;
  const corners = new Set<number>();
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n;
    const q = (i + 1) % n;
    const ax = (pts[i * 2] ?? 0) - (pts[p * 2] ?? 0);
    const ay = (pts[i * 2 + 1] ?? 0) - (pts[p * 2 + 1] ?? 0);
    const bx = (pts[q * 2] ?? 0) - (pts[i * 2] ?? 0);
    const by = (pts[q * 2 + 1] ?? 0) - (pts[i * 2 + 1] ?? 0);
    const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    if (turn > (35 * Math.PI) / 180) corners.add(i);
  }
  return { pts, corners };
}

/** 隣と重なる点と、始点に戻ってくる終点を落とす。 */
function dedupe(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] ?? 0;
    const y = pts[i + 1] ?? 0;
    const n = out.length;
    if (n >= 2 && Math.hypot(x - (out[n - 2] ?? 0), y - (out[n - 1] ?? 0)) < 1e-6) continue;
    out.push(x, y);
  }
  while (
    out.length >= 4 &&
    Math.hypot((out[0] ?? 0) - (out.at(-2) ?? 0), (out[1] ?? 0) - (out.at(-1) ?? 0)) < 1e-6
  ) {
    out.length -= 2;
  }
  return out;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** 形の輪郭を、切らずにそのまま（細かい折れ線で）返す。 */
export function outline(p: Input): PaperPath {
  return paperPath(...densify(toPrimitive(p)).map((d) => d.pts));
}

// ---------------------------------------------------------------------------
// cutPaper

export interface CutOptions {
  seed: number;
  /**
   * はさみを入れる回数の目安（輪郭 1 周ぶん）。多いほど元の形に近い。
   * 省略時は輪郭の長さから決める（約 36 単位に 1 回、最低 8 回）。
   */
  facets?: number;
  /**
   * 頂点のずれの大きさ（設計空間の単位）。省略時は形の大きさの 2%。
   * 0 にすると、ずれのない正しい多角形になる。
   */
  jitter?: number;
}

/**
 * はさみで切ったような、わずかに不揃いな多角形を作る。
 * 角（多角形の頂点や SVG の鋭い折れ目）は残し、曲線は長さの揃わない直線の連なりにする。
 */
export function cutPaper(input: Input, opts: CutOptions): PaperPath {
  const dense = densify(toPrimitive(input));
  const rand = rng(opts.seed);
  const out: number[][] = [];
  for (const d of dense) {
    const n = d.pts.length / 2;
    if (n < 3) continue;
    const L = contourLength(d.pts);
    const size = sizeOf(d.pts);
    const facets = Math.max(3, opts.facets ?? Math.max(8, Math.round(L / 36)));
    const jitter = opts.jitter ?? size * 0.02;
    const step = L / facets;
    const cum = cumulative(d.pts);
    const orient = signedArea(d.pts) >= 0 ? 1 : -1;

    // 角で輪郭を区切る。角がなければ、乱数の位相から 1 周。
    const cornerList = [...d.corners].sort((a, b) => a - b);
    const stations: { s: number; corner: boolean }[] = [];
    if (cornerList.length === 0) {
      const phase = rand() * step;
      const k = facets;
      for (let j = 0; j < k; j++) {
        const u = j === 0 ? 0 : rand.signed() * 0.38;
        stations.push({ s: (phase + (j + u) * step) % L, corner: false });
      }
    } else {
      for (let ci = 0; ci < cornerList.length; ci++) {
        const a = cum[cornerList[ci] ?? 0] ?? 0;
        const nextIdx = cornerList[(ci + 1) % cornerList.length] ?? 0;
        let b = cum[nextIdx] ?? 0;
        if (b <= a) b += L;
        const run = b - a;
        stations.push({ s: a, corner: true });
        const k = Math.max(1, Math.round(run / step));
        for (let j = 1; j < k; j++) {
          const u = rand.signed() * 0.38;
          stations.push({ s: (a + ((j + u) / k) * run) % L, corner: false });
        }
      }
    }

    const pts: number[] = [];
    for (const st of stations) {
      const [x, y, nx, ny] = sampleAt(d.pts, cum, L, st.s, orient);
      if (st.corner) {
        pts.push(x + rand.signed() * jitter * 0.6, y + rand.signed() * jitter * 0.6);
      } else {
        const off = rand.signed() * jitter;
        pts.push(x + nx * off, y + ny * off);
      }
    }
    out.push(pts);
  }
  return paperPath(...out);
}

function sizeOf(pts: readonly number[]): number {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i] ?? 0);
    x1 = Math.max(x1, pts[i] ?? 0);
    y0 = Math.min(y0, pts[i + 1] ?? 0);
    y1 = Math.max(y1, pts[i + 1] ?? 0);
  }
  return Math.max(x1 - x0, y1 - y0);
}

function cumulative(pts: readonly number[]): number[] {
  const n = pts.length / 2;
  const cum = [0];
  for (let i = 1; i < n; i++) {
    cum.push(
      (cum[i - 1] ?? 0) +
        Math.hypot(
          (pts[i * 2] ?? 0) - (pts[i * 2 - 2] ?? 0),
          (pts[i * 2 + 1] ?? 0) - (pts[i * 2 - 1] ?? 0),
        ),
    );
  }
  return cum;
}

/** 輪郭上の弧長 s の位置と、外向きの法線。 */
function sampleAt(
  pts: readonly number[],
  cum: readonly number[],
  L: number,
  s: number,
  orient: number,
): [number, number, number, number] {
  const n = pts.length / 2;
  s = ((s % L) + L) % L;
  // 二分探索
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((cum[mid] ?? 0) <= s) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const j = (i + 1) % n;
  const x0 = pts[i * 2] ?? 0;
  const y0 = pts[i * 2 + 1] ?? 0;
  const x1 = pts[j * 2] ?? 0;
  const y1 = pts[j * 2 + 1] ?? 0;
  const segLen = j === 0 ? L - (cum[i] ?? 0) : (cum[j] ?? 0) - (cum[i] ?? 0);
  const t = segLen > 0 ? (s - (cum[i] ?? 0)) / segLen : 0;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  return [x0 + dx * t, y0 + dy * t, (orient * dy) / len, (orient * -dx) / len];
}

// ---------------------------------------------------------------------------
// tornEdge

export interface TornEdgeOptions {
  seed: number;
  /** 縁の不規則さの大きさ（設計空間の単位）。 */
  roughness: number;
  /**
   * 元の輪郭から外へ出す平均の幅。省略時は roughness と同じ（外側にもう一回りの縁）。
   * 0 にすると、元の輪郭の内外に揺らいだ「ちぎった輪郭そのもの」になる。
   */
  offset?: number;
  /** 点の間隔。省略時は roughness / 3（最小 1.5）。 */
  spacing?: number;
}

/**
 * ちぎった紙の縁。元の輪郭のまわりに、不規則で細かい輪郭を返す。
 * 大小 3 段のノイズを重ねる（大きなうねり、繊維の毛羽）。
 */
export function tornEdge(path: PaperPath, opts: TornEdgeOptions): PaperPath {
  const rough = opts.roughness;
  const offset = opts.offset ?? rough;
  const spacing = opts.spacing ?? Math.max(1.5, rough / 3);
  const out: number[][] = [];
  path.contours.forEach((c, ci) => {
    const n0 = c.length / 2;
    if (n0 < 3) return;
    const L = contourLength(c);
    const cum = cumulative(c);
    const orient = signedArea(c) >= 0 ? 1 : -1;
    const n = Math.max(12, Math.ceil(L / spacing));
    const s1 = opts.seed * 31 + ci * 7 + 1;
    const pts: number[] = [];
    for (let k = 0; k < n; k++) {
      const s = (k / n) * L;
      const [x, y, nx, ny] = sampleAt(c, cum, L, s, orient);
      // 周期をそろえるため、輪郭の終わりで始まりに戻るように重みをかける
      const w = s / L;
      const field = (seed: number, scale: number) =>
        noise1(seed, s / scale) * (1 - w) + noise1(seed, (s - L) / scale) * w;
      const v =
        0.55 * field(s1, rough * 6) +
        0.3 * field(s1 + 1, rough * 1.8) +
        0.15 * field(s1 + 2, rough * 0.6);
      let d = offset + rough * v;
      if (offset > 0) d = Math.max(offset * 0.15, d);
      pts.push(x + nx * d, y + ny * d);
    }
    out.push(pts);
  });
  return paperPath(...out);
}
