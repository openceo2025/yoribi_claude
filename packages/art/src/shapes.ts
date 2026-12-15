// やわらかい形を、点の並び（PaperPath）として作る道具。直線や角は使わない。
// 縁のちぎれは素材（washi）が足すので、ここではなめらかな元の形だけを作る。

import { paperPath, rng, type PaperPath } from '@yoribi/stage';

export type Pt = [number, number];

const TAU = Math.PI * 2;

export function fromPoints(pts: readonly Pt[]): PaperPath {
  return paperPath(pts.flatMap((p) => [p[0], p[1]]));
}

/** 楕円（中心 cx, cy） */
export function oval(rx: number, ry: number, cx = 0, cy = 0, n = 48): PaperPath {
  return fromPoints(
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt;
    }),
  );
}

/**
 * 原点から見た放射状の輪郭。r(a) は角度 a（0 = 右、時計回り、y 下向き）での半径。
 */
export function radial(r: (a: number) => number, cx = 0, cy = 0, n = 72): PaperPath {
  return fromPoints(
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      const rr = r(a);
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as Pt;
    }),
  );
}

export interface Blob {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** 楕円をいくつか合わせた形（原点から放射状に、いちばん遠い縁を取る）。原点は形の中にあること。 */
export function blobUnion(blobs: readonly Blob[], n = 96): PaperPath {
  return radial(
    (a) => {
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let best = 0;
      for (const b of blobs) {
        // 原点 + t(dx,dy) が楕円の中にある最大の t
        const A = (dx * dx) / (b.rx * b.rx) + (dy * dy) / (b.ry * b.ry);
        const B = -2 * ((b.cx * dx) / (b.rx * b.rx) + (b.cy * dy) / (b.ry * b.ry));
        const C = (b.cx * b.cx) / (b.rx * b.rx) + (b.cy * b.cy) / (b.ry * b.ry) - 1;
        const disc = B * B - 4 * A * C;
        if (disc < 0) continue;
        const t = (-B + Math.sqrt(disc)) / (2 * A);
        if (t > best) best = t;
      }
      return best;
    },
    0,
    0,
    n,
  );
}

/**
 * 顔の見えている所：楕円のうち、前髪の線より下。前髪の線は x の関数 fringe(x)。
 */
export function faceWindow(
  rx: number,
  ry: number,
  fringe: (x: number) => number,
  n = 64,
): PaperPath {
  const pts: Pt[] = [];
  // 前髪の線と楕円の交わる x を探す
  const inside = (x: number) => {
    const y = fringe(x);
    return (x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1;
  };
  let X = 0;
  for (let x = 0; x <= rx; x += rx / 200) {
    if (!inside(x) || !inside(-x)) break;
    X = x;
  }
  // 前髪の線を左から右へ
  const m = 24;
  for (let i = 0; i <= m; i++) {
    const x = -X + (2 * X * i) / m;
    pts.push([x, fringe(x)]);
  }
  // 右の交点から、楕円の下を回って左の交点へ
  const a0 = Math.atan2(fringe(X) / ry, X / rx);
  const a1 = Math.atan2(fringe(-X) / ry, -X / rx);
  let end = a1;
  while (end < a0) end += TAU;
  for (let i = 1; i < n; i++) {
    const a = a0 + ((end - a0) * i) / n;
    pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return fromPoints(pts);
}

/**
 * 帯（手足）：start から end へ、太さ w0 → w1、両端は丸い。
 */
export function strip(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w0: number,
  w1: number,
  n = 14,
): PaperPath {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;
  const pts: Pt[] = [];
  const r0 = w0 / 2;
  const r1 = w1 / 2;
  // 終わりの半円
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    pts.push([x1 + (ux * c + nx * s) * r1, y1 + (uy * c + ny * s) * r1]);
  }
  // 始まりの半円
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    pts.push([x0 + (ux * c + nx * s) * r0, y0 + (uy * c + ny * s) * r0]);
  }
  return fromPoints(pts);
}

/**
 * 胴（服と一体）：上の幅 top、下の幅 bottom、高さ h。下端 y=bottomY から上へ。
 * 洋梨・豆・釣鐘をなめらかにつなぐ。bulge で腹のふくらみ。
 */
export function body(
  top: number,
  bottom: number,
  h: number,
  bottomY: number,
  o: { bulge?: number; hem?: number; lean?: number } = {},
): PaperPath {
  const bulge = o.bulge ?? 0.12;
  const hem = o.hem ?? 0.06;
  const lean = o.lean ?? 0;
  const n = 40;
  const right: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n; // 0 = 下, 1 = 上
    const base = bottom + (top - bottom) * Math.pow(u, 0.9);
    const w = (base / 2) * (1 + bulge * Math.sin(Math.PI * Math.min(1, u * 1.3)));
    const y = bottomY - h * u;
    right.push([w + lean * u * h * 0.1, y]);
  }
  const pts: Pt[] = [];
  // 肩：上を丸く
  const topY = bottomY - h;
  const tw = top / 2;
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (Math.PI * i) / 12;
    pts.push([Math.cos(a) * tw + lean * h * 0.1, topY + Math.sin(a) * tw * 0.45]);
  }
  for (let i = n; i >= 0; i--) pts.push(right[i] as Pt);
  // 裾：ゆるい弧
  for (let i = 1; i < 12; i++) {
    const u = i / 12;
    const x = bottom / 2 - bottom * u;
    pts.push([x, bottomY + Math.sin(Math.PI * u) * h * hem]);
  }
  for (let i = 0; i <= n; i++) {
    const p = right[i] as Pt;
    pts.push([-p[0] + 2 * lean * (i / n) * h * 0.1, p[1]]);
  }
  return fromPoints(pts);
}

/** 葉（椰子の葉や草）：根元 (0,0) から角度 a へ長さ L、幅 w。くし形の切れこみつき */
export function frond(
  L: number,
  w: number,
  a: number,
  droop: number,
  seed: number,
  cuts = 9,
): PaperPath {
  const r = rng(seed);
  const n = 60;
  const c: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const along = u * L;
    const sag = droop * u * u * L;
    c.push([Math.cos(a) * along - Math.sin(a) * sag, Math.sin(a) * along + Math.cos(a) * sag]);
  }
  const ph1 = r() * Math.PI;
  const ph2 = r() * Math.PI;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = c[i] as Pt;
    const q0 = c[Math.max(0, i - 1)] as Pt;
    const q1 = c[Math.min(n, i + 1)] as Pt;
    const dx = q1[0] - q0[0];
    const dy = q1[1] - q0[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const base = w * Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.95)) * (1 - u * 0.3);
    const nl = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(u * cuts * Math.PI + ph1)), 0.6);
    const nr = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(u * cuts * Math.PI + ph2)), 0.6);
    left.push([p[0] + nx * base * nl, p[1] + ny * base * nl]);
    right.push([p[0] - nx * base * nr, p[1] - ny * base * nr]);
  }
  return fromPoints([...left, ...right.reverse()]);
}

/** なめらかな閉じた曲線（点を通る）：Catmull-Rom で細かくする */
export function smoothClosed(pts: readonly Pt[], per = 8): PaperPath {
  const out: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n] as Pt;
    const p1 = pts[i] as Pt;
    const p2 = pts[(i + 1) % n] as Pt;
    const p3 = pts[(i + 2) % n] as Pt;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return fromPoints(out);
}

/** 太い曲線の帯（幹、流木、綱）：中心線の点と太さ */
export function ribbon(center: readonly Pt[], width: (u: number) => number, per = 6): PaperPath {
  // 中心線を細かく
  const c: Pt[] = [];
  const n = center.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = center[Math.max(0, i - 1)] as Pt;
    const p1 = center[i] as Pt;
    const p2 = center[i + 1] as Pt;
    const p3 = center[Math.min(n - 1, i + 2)] as Pt;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, cc: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + cc) * t +
          (2 * a - 5 * b + 4 * cc - d) * t2 +
          (-a + 3 * b - 3 * cc + d) * t3);
      c.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  c.push(center[n - 1] as Pt);
  const L: Pt[] = [];
  const R: Pt[] = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)] as Pt;
    const b = c[Math.min(c.length - 1, i + 1)] as Pt;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const w = width(i / (c.length - 1)) / 2;
    const p = c[i] as Pt;
    L.push([p[0] - (dy / len) * w, p[1] + (dx / len) * w]);
    R.push([p[0] + (dy / len) * w, p[1] - (dx / len) * w]);
  }
  // 端を丸く
  const end = c[c.length - 1] as Pt;
  const start = c[0] as Pt;
  const capE: Pt[] = [];
  const capS: Pt[] = [];
  const wE = width(1) / 2;
  const wS = width(0) / 2;
  const lastL = L[L.length - 1] as Pt;
  const firstR = R[0] as Pt;
  const aE = Math.atan2(lastL[1] - end[1], lastL[0] - end[0]);
  for (let k = 1; k < 8; k++) {
    const a = aE - (Math.PI * k) / 8;
    capE.push([end[0] + Math.cos(a) * wE, end[1] + Math.sin(a) * wE]);
  }
  const aS = Math.atan2(firstR[1] - start[1], firstR[0] - start[0]);
  for (let k = 1; k < 8; k++) {
    const a = aS - (Math.PI * k) / 8;
    capS.push([start[0] + Math.cos(a) * wS, start[1] + Math.sin(a) * wS]);
  }
  return fromPoints([...L, ...capE, ...R.reverse(), ...capS]);
}

/** 不揃いな丸（岩、実、雲）：半径に低い周波数のゆらぎ */
export function lumpy(
  rx: number,
  ry: number,
  seed: number,
  amount = 0.12,
  cx = 0,
  cy = 0,
): PaperPath {
  const r = rng(seed);
  const k = Array.from({ length: 4 }, () => [r() * TAU, r.signed() * amount] as const);
  return radial(
    (a) => {
      let f = 1;
      k.forEach(([ph, am], i) => (f += am * Math.sin(a * (i + 2) + ph)));
      const c = Math.cos(a);
      const s = Math.sin(a);
      return f / Math.sqrt((c * c) / (rx * rx) + (s * s) / (ry * ry));
    },
    cx,
    cy,
  );
}
