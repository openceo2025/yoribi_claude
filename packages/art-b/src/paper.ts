// 色紙の素材。
//
// - 紙の厚み：ずらした硬い影（ぼかさない）。1 方向（右下）、どこでも同じ長さ。
// - 切り口：はさみの跡＝面取りされた短い直線の連なり（cutPaper の facets を少なめに）。
// - 面の中にグラデーションを入れない。紙の目は、焼く層（cache）の大きな紙にだけ薄く。

import {
  applyGrain,
  cutPaper,
  material,
  pathBounds,
  type DrawState,
  type LightSample,
  type Material,
  type PaperPath,
  type Primitive,
} from '@yoribi/stage';
import { SHADOW } from './palette.ts';

export interface CutOptions {
  /** 影を落とすか（既定 true） */
  shadow?: boolean;
  /** 影の色（既定は暖かい半透明の焦げ茶） */
  shadowColor?: string;
  /** 影の長さの倍率（既定 1。遠い物は 0.6 など） */
  depth?: number;
  /** 紙の目（焼く層の大きな紙にだけ） */
  grain?: number;
}

/** 色紙 1 枚：塗り＋ずらした硬い影。 */
export function cut(fill: string, o: CutOptions = {}): Material {
  const shadow = o.shadow ?? true;
  const k = o.depth ?? 1;
  const dx = SHADOW.dx * k;
  const dy = SHADOW.dy * k;
  const color = o.shadowColor ?? SHADOW.color;
  return material(
    (ctx, path, s) => {
      const p = s.path2d(path);
      if (shadow) {
        const [lx, ly] = s.worldVectorToLocal(dx, dy);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.fillStyle = color;
        ctx.fill(p, 'evenodd');
        ctx.restore();
      }
      ctx.fillStyle = fill;
      ctx.fill(p, 'evenodd');
      if (o.grain) applyGrain(ctx, path, s, { amount: o.grain, size: 1.4 });
    },
    shadow ? Math.hypot(dx, dy) + 2 : 0,
  );
}

/** 影のない紙（目、鼻、紙の上に描いた印）。 */
export function ink(fill: string): Material {
  return material((ctx, path, s) => {
    ctx.fillStyle = fill;
    ctx.fill(s.path2d(path), 'evenodd');
  });
}

/** 素材の中で node.data の色を読む色紙（残る層。色がめくりの間に変わる）。 */
export function cutFromData(key: string, o: CutOptions = {}): Material {
  const cache = new Map<string, Material>();
  return material(
    (ctx, path, s) => {
      const c = s.node.data[key] as string | undefined;
      if (!c) return;
      let m = cache.get(c);
      if (!m) {
        m = cut(c, o);
        if (cache.size > 64) cache.clear();
        cache.set(c, m);
      }
      m.draw(ctx, path, s);
    },
    o.shadow === false ? 0 : Math.hypot(SHADOW.dx, SHADOW.dy) * (o.depth ?? 1) + 2,
  );
}

/**
 * はさみで切る：面取りされた短い直線の連なり。
 * step はひと切りの長さの目安（単位）。小さい形ほど細かく切る。
 */
export function snip(
  shape: Primitive | string | PaperPath,
  seed: number,
  o: { step?: number; jitter?: number } = {},
): PaperPath {
  const probe = cutPaper(shape, { seed, jitter: 0, facets: 64 });
  const b = pathBounds(probe);
  const perimeter = 2 * (b.width + b.height);
  const step = o.step ?? 34;
  const facets = Math.max(6, Math.round(perimeter / step));
  return cutPaper(shape, {
    seed,
    facets,
    jitter: o.jitter ?? Math.min(4, Math.max(0.8, Math.min(b.width, b.height) * 0.012)),
  });
}

/** 点の配列（[x, y, x, y, ...]）を、角を残したまま切る。 */
export const pts = (...xy: number[]): Primitive => ({ kind: 'polygon', points: xy });

// ---------------------------------------------------------------------------
// 夜：火の側だけ明るい紙を重ね、反対側に切り紙の影を落とす（平面的な光）

export type ReadLight = (s: DrawState) => LightSample | null;
export const liveLight: ReadLight = (s) => s.light();
/** 焼く物（木や岩）は、作ったときに決めた光を親の data.light から読む */
export const fixedLight: ReadLight = (s) =>
  (s.node.parent?.data['light'] as LightSample | undefined) ??
  (s.node.data['light'] as LightSample | undefined) ??
  null;

export interface NightPaperOptions {
  /** 火の側に重ねる明るい紙の色 */
  lit: string;
  read?: ReadLight;
  /** 影を落とすか（既定 true） */
  shadow?: boolean;
  /** 影の最大の長さ（単位） */
  reach?: number;
  /**
   * 'split'（既定）：光の側の半分に明るい紙を重ねる（木や岩）。
   * 'whole'：紙 1 枚ごと、光の強さで明るい紙へ寄せる（キャラの小さな部品。顔を割らない）
   */
  mode?: 'split' | 'whole';
}

/** 夜の色紙：暗い地の色 → 火の側の半分を明るい紙で → 火と反対側へ硬い影。 */
export function nightCut(fill: string, o: NightPaperOptions): Material {
  const read = o.read ?? liveLight;
  const reach = o.reach ?? 70;
  return material((ctx, path, s) => {
    const p = s.path2d(path);
    const l = read(s);
    if (o.shadow !== false && l && l.intensity > 0.02) {
      const len = o.mode === 'whole' ? reach : 10 + reach * Math.min(1, l.distance);
      const [dx, dy] = s.worldVectorToLocal(-l.dirX * len, -l.dirY * len * 0.55);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, 0.3 + l.intensity);
      ctx.translate(dx, dy);
      ctx.fillStyle = SHADOW.night;
      ctx.fill(p, 'evenodd');
      ctx.restore();
    }
    ctx.fillStyle = fill;
    ctx.fill(p, 'evenodd');
    if (!l || l.intensity <= 0.03) return;
    if (o.mode === 'whole') {
      ctx.globalAlpha *= Math.min(0.9, l.intensity * 1.1);
      ctx.fillStyle = o.lit;
      ctx.fill(p, 'evenodd');
      return;
    }
    const [dx, dy] = s.worldVectorToLocal(l.dirX, l.dirY);
    const len = Math.hypot(dx, dy) || 1;
    const b = pathBounds(path);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    // 光の側の 4 割ほどに、明るい紙を硬い縁で重ねる
    const shift = Math.min(b.width, b.height) * 0.1;
    ctx.save();
    ctx.clip(p, 'evenodd');
    ctx.globalAlpha *= Math.min(0.92, 0.25 + l.intensity);
    ctx.fillStyle = o.lit;
    ctx.translate(cx + (dx / len) * shift, cy + (dy / len) * shift);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillRect(0, -3000, 3000, 6000);
    ctx.restore();
  }, reach + 20);
}
