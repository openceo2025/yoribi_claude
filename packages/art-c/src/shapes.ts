// 版木を彫ったような輪郭。はさみの多角形（cutPaper）ではなく、なめらかな線が、彫刻刀でわずかに波打つ。

import {
  contourLength,
  noise1,
  outline,
  paperPath,
  signedArea,
  type PaperPath,
} from '@yoribi/stage';

type Input = Parameters<typeof outline>[0];

export interface CarveOptions {
  /** 波打ちの大きさ（単位）。既定 2 */
  amp?: number;
  /** 波の長さ（単位）。既定 60 */
  wave?: number;
  /** 点の間隔（単位）。既定 5 */
  step?: number;
}

/** 輪郭を細かく取り直し、法線の向きへゆるいノイズでずらす。同じ seed なら同じ形。 */
export function carve(input: Input, seed: number, o: CarveOptions = {}): PaperPath {
  const amp = o.amp ?? 2;
  const wave = o.wave ?? 60;
  const step = o.step ?? 5;
  const base = outline(input);
  const out: number[][] = [];
  base.contours.forEach((c, ci) => {
    const n = c.length / 2;
    if (n < 3) return;
    const L = contourLength(c);
    const count = Math.max(8, Math.round(L / step));
    const orient = signedArea(c) >= 0 ? 1 : -1;
    // 弧長でたどる
    const cum: number[] = [0];
    for (let i = 1; i <= n; i++) {
      const a = (i - 1) % n;
      const b = i % n;
      cum.push(
        (cum[i - 1] ?? 0) +
          Math.hypot((c[b * 2] ?? 0) - (c[a * 2] ?? 0), (c[b * 2 + 1] ?? 0) - (c[a * 2 + 1] ?? 0)),
      );
    }
    const pts: number[] = [];
    let seg = 0;
    for (let k = 0; k < count; k++) {
      const s = (k / count) * L;
      while (seg < n - 1 && (cum[seg + 1] ?? 0) < s) seg++;
      const a = seg;
      const b = (seg + 1) % n;
      const len = (cum[seg + 1] ?? 0) - (cum[seg] ?? 0) || 1;
      const t = (s - (cum[seg] ?? 0)) / len;
      const ax = c[a * 2] ?? 0;
      const ay = c[a * 2 + 1] ?? 0;
      const bx = c[b * 2] ?? 0;
      const by = c[b * 2 + 1] ?? 0;
      const dx = bx - ax;
      const dy = by - ay;
      const dl = Math.hypot(dx, dy) || 1;
      const nx = (orient * dy) / dl;
      const ny = (orient * -dx) / dl;
      // 1 周でつながるノイズ（終わりと始まりで同じ値になるよう、2 つを混ぜる）
      const u = s / wave;
      const U = L / wave;
      const w = s / L;
      const off = amp * ((1 - w) * noise1(seed + ci * 101, u) + w * noise1(seed + ci * 101, u - U));
      pts.push(ax + dx * t + nx * off, ay + dy * t + ny * off);
    }
    out.push(pts);
  });
  return paperPath(...out);
}

/** 1 周がでこぼこの円（雲、もじゃもじゃの髪、葉の茂み）。 */
export function lobed(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lobes: number,
  depth: number,
  phase = 0,
): string {
  const pts: string[] = [];
  const n = lobes * 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + phase;
    const kk = 1 - depth + depth * Math.sin(((i % 12) / 12) * Math.PI);
    pts.push(
      `${(cx + Math.cos(a) * rx * kk).toFixed(1)} ${(cy + Math.sin(a) * ry * kk).toFixed(1)}`,
    );
  }
  return `M ${pts.join(' L ')} Z`;
}
