// 紙の輪郭（PaperPath）。
//
// 輪郭は「閉じた多角形の集まり」。点は平らな配列 [x0, y0, x1, y1, ...] で持つ。
// 塗りは偶奇規則（evenodd）。輪郭の中に輪郭を置くと穴になる。
// PaperPath は作ったあと変更しない（描画側が Path2D をこれをキーにしてキャッシュする）。

import type { Rect } from './math.ts';

export type Contour = readonly number[];

export interface PaperPath {
  readonly contours: readonly Contour[];
}

export function paperPath(...contours: Contour[]): PaperPath {
  return Object.freeze({ contours: Object.freeze(contours.map((c) => Object.freeze([...c]))) });
}

const boundsCache = new WeakMap<PaperPath, Rect>();

/** 輪郭の外接矩形（PaperPath は作ったら変えない約束なので、一度だけ測る）。 */
export function pathBounds(path: PaperPath): Rect {
  const hit = boundsCache.get(path);
  if (hit) return hit;
  const r = Object.freeze(measureBounds(path));
  boundsCache.set(path, r);
  return r;
}

function measureBounds(path: PaperPath): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const c of path.contours) {
    for (let i = 0; i < c.length; i += 2) {
      const x = c[i] ?? 0;
      const y = c[i + 1] ?? 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x0 === Infinity) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** 偶奇規則で点が中にあるか。 */
export function pathContains(path: PaperPath, x: number, y: number): boolean {
  let inside = false;
  for (const c of path.contours) {
    const n = c.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = c[i * 2] ?? 0;
      const yi = c[i * 2 + 1] ?? 0;
      const xj = c[j * 2] ?? 0;
      const yj = c[j * 2 + 1] ?? 0;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** 符号つき面積（y 下向きの座標で、正なら時計回り）。 */
export function signedArea(c: Contour): number {
  let a = 0;
  const n = c.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    a += (c[j * 2] ?? 0) * (c[i * 2 + 1] ?? 0) - (c[i * 2] ?? 0) * (c[j * 2 + 1] ?? 0);
  }
  return a / 2;
}

export function contourLength(c: Contour): number {
  let len = 0;
  const n = c.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    len += Math.hypot((c[j * 2] ?? 0) - (c[i * 2] ?? 0), (c[j * 2 + 1] ?? 0) - (c[i * 2 + 1] ?? 0));
  }
  return len;
}

export function transformPath(
  path: PaperPath,
  f: (x: number, y: number) => readonly [number, number],
): PaperPath {
  return paperPath(
    ...path.contours.map((c) => {
      const out: number[] = [];
      for (let i = 0; i < c.length; i += 2) {
        const [x, y] = f(c[i] ?? 0, c[i + 1] ?? 0);
        out.push(x, y);
      }
      return out;
    }),
  );
}

/** 平行移動した輪郭。 */
export const translatePath = (path: PaperPath, dx: number, dy: number) =>
  transformPath(path, (x, y) => [x + dx, y + dy]);

// ---------------------------------------------------------------------------
// SVG のパス文字列を折れ線にする（M L H V C S Q T A Z、大文字と小文字）。

const TOKEN = /[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;

/** SVG の d 属性を、細かい折れ線の輪郭にする。`tolerance` は曲線を何単位ごとに区切るか。 */
export function parseSvgPath(d: string, tolerance = 2): PaperPath {
  const tokens = d.match(TOKEN) ?? [];
  const contours: number[][] = [];
  let cur: number[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // 直前の制御点（S と T の反射に使う）
  let cx = 0;
  let cy = 0;
  let prev = '';

  const num = () => {
    const t = tokens[i++];
    if (t === undefined || /[A-Za-z]/.test(t)) throw new Error(`SVG パスの数が足りない: ${d}`);
    return Number(t);
  };
  const close = () => {
    if (cur.length >= 6) contours.push(cur);
    cur = [];
  };
  const lineTo = (nx: number, ny: number) => {
    if (cur.length === 0) cur.push(x, y);
    cur.push(nx, ny);
    x = nx;
    y = ny;
  };
  const cubic = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    const est =
      Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2);
    const n = Math.max(2, Math.ceil(est / tolerance));
    const x0 = x;
    const y0 = y;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      lineTo(
        u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
      );
    }
    cx = x2;
    cy = y2;
  };
  const quad = (x1: number, y1: number, x2: number, y2: number) => {
    cubic(
      x + (2 / 3) * (x1 - x),
      y + (2 / 3) * (y1 - y),
      x2 + (2 / 3) * (x1 - x2),
      y2 + (2 / 3) * (y1 - y2),
      x2,
      y2,
    );
    cx = x1;
    cy = y1;
  };

  while (i < tokens.length) {
    const t = tokens[i] ?? '';
    if (/[A-Za-z]/.test(t)) {
      cmd = t;
      i++;
    } else if (cmd === '') {
      throw new Error(`SVG パスが命令で始まっていない: ${d}`);
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': {
        close();
        x = ox + num();
        y = oy + num();
        sx = x;
        sy = y;
        cur.push(x, y);
        cmd = rel ? 'l' : 'L'; // M のあとに続く座標は L
        break;
      }
      case 'L':
        lineTo(ox + num(), oy + num());
        break;
      case 'H':
        lineTo(ox + num(), y);
        break;
      case 'V':
        lineTo(x, oy + num());
        break;
      case 'C': {
        const a = [num(), num(), num(), num(), num(), num()] as const;
        cubic(ox + a[0], oy + a[1], ox + a[2], oy + a[3], ox + a[4], oy + a[5]);
        break;
      }
      case 'S': {
        const a = [num(), num(), num(), num()] as const;
        const r = /[CcSs]/.test(prev);
        cubic(r ? 2 * x - cx : x, r ? 2 * y - cy : y, ox + a[0], oy + a[1], ox + a[2], oy + a[3]);
        break;
      }
      case 'Q': {
        const a = [num(), num(), num(), num()] as const;
        quad(ox + a[0], oy + a[1], ox + a[2], oy + a[3]);
        break;
      }
      case 'T': {
        const a = [num(), num()] as const;
        const r = /[QqTt]/.test(prev);
        quad(r ? 2 * x - cx : x, r ? 2 * y - cy : y, ox + a[0], oy + a[1]);
        break;
      }
      case 'A': {
        const a = [num(), num(), num(), num(), num(), num(), num()] as const;
        arcTo(a[0], a[1], a[2], a[3] !== 0, a[4] !== 0, ox + a[5], oy + a[6]);
        break;
      }
      case 'Z':
        if (cur.length > 0) {
          x = sx;
          y = sy;
        }
        close();
        break;
      default:
        throw new Error(`SVG パスの命令を読めない: ${cmd}`);
    }
    prev = cmd;
  }
  close();
  return paperPath(...contours);

  // SVG 仕様 F.6.5 の中心パラメータ化
  function arcTo(
    rx: number,
    ry: number,
    rotDeg: number,
    large: boolean,
    sweep: boolean,
    x2: number,
    y2: number,
  ) {
    if (rx === 0 || ry === 0) {
      lineTo(x2, y2);
      return;
    }
    const phi = (rotDeg * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x - x2) / 2;
    const dy = (y - y2) / 2;
    const x1p = cos * dx + sin * dy;
    const y1p = -sin * dx + cos * dy;
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) {
      rx *= Math.sqrt(lam);
      ry *= Math.sqrt(lam);
    }
    const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = Math.sqrt(Math.max(0, num2 / den));
    if (large === sweep) co = -co;
    const cxp = (co * rx * y1p) / ry;
    const cyp = (-co * ry * x1p) / rx;
    const ccx = cos * cxp - sin * cyp + (x + x2) / 2;
    const ccy = sin * cxp + cos * cyp + (y + y2) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => {
      const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      return a;
    };
    const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && dth > 0) dth -= 2 * Math.PI;
    if (sweep && dth < 0) dth += 2 * Math.PI;
    const n = Math.max(2, Math.ceil((Math.abs(dth) * Math.max(rx, ry)) / tolerance));
    for (let k = 1; k <= n; k++) {
      const th = th1 + (dth * k) / n;
      const px = rx * Math.cos(th);
      const py = ry * Math.sin(th);
      lineTo(cos * px - sin * py + ccx, sin * px + cos * py + ccy);
    }
  }
}
