// 2D アフィン行列と小さな数学の道具。
//
// 行列は [a, b, c, d, e, f]（Canvas の setTransform と同じ並び）。
//   x' = a*x + c*y + e
//   y' = b*x + d*y + f

export type Mat = [number, number, number, number, number, number];

export const identity = (): Mat => [1, 0, 0, 1, 0, 0];

/** m · n（先に n、次に m を当てる）。 */
export function multiply(m: Readonly<Mat>, n: Readonly<Mat>): Mat {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Readonly<Mat>): Mat {
  const det = m[0] * m[3] - m[1] * m[2];
  if (det === 0) return [0, 0, 0, 0, 0, 0];
  const id = 1 / det;
  return [
    m[3] * id,
    -m[1] * id,
    -m[2] * id,
    m[0] * id,
    (m[2] * m[5] - m[3] * m[4]) * id,
    (m[1] * m[4] - m[0] * m[5]) * id,
  ];
}

export function apply(m: Readonly<Mat>, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** 平行移動を除いて当てる（向きだけ変える）。 */
export function applyVector(m: Readonly<Mat>, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
}

/** translate(x,y) · rotate(r) · scale(sx,sy) · translate(-px,-py) */
export function compose(
  x: number,
  y: number,
  rotation: number,
  sx: number,
  sy: number,
  px = 0,
  py = 0,
): Mat {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  return [a, b, c, d, x - (a * px + c * py), y - (b * px + d * py)];
}

/** 行列の平均的な拡大率（線の太さを画素にそろえるときに使う）。 */
export function scaleOf(m: Readonly<Mat>): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const deg = (d: number) => (d * Math.PI) / 180;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
