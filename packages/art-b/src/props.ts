// 景色と小物の切り紙：椰子、岩、流木、葉、波、写真の板（スナップとテープ）、札、はさみ。
// 影の決まりはキャラと同じ（右下へ、同じ長さ、暖かい半透明）。背景は色数と濃さを抑える。

import {
  cutPaper,
  Group,
  hash,
  material,
  PhotoItem,
  polygon,
  rng,
  roundRect,
  Shape,
  TextBlock,
  type Material,
  type PaperPath,
  type PhotoStyle,
  type TextStyle,
} from '@yoribi/stage';
import { cut, ink, pts, snip } from './paper.ts';
import { INK, PAPER, SHADOW } from './palette.ts';
import { styles } from './text.ts';
import { darker } from './figure.ts';

// ---------------------------------------------------------------------------
// 椰子

/** 椰子の幹：根もとから冠へ、段ごとに少しずつ折れる切り紙（刻みのある縁） */
export function palmTrunk(
  base: [number, number],
  top: [number, number],
  seed: number,
  color: string,
  w0 = 46,
  w1 = 26,
): PaperPath {
  const n = 9;
  const left: number[] = [];
  const right: number[] = [];
  const r = rng(seed);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    // ゆるく弓なりに
    const bow = Math.sin(u * Math.PI) * 70;
    const x = base[0] + (top[0] - base[0]) * u + bow;
    const y = base[1] + (top[1] - base[1]) * u;
    const w = (w0 + (w1 - w0) * u) / 2;
    // 段の刻み：段ごとに外へ少し張り出す
    const notch = i % 1 === 0 ? 6 + r() * 3 : 0;
    left.push(x - w - notch, y, x - w + 2, y - 10);
    right.push(x + w + notch, y, x + w - 2, y - 10);
  }
  const outline: number[] = [];
  for (let i = 0; i < left.length; i += 2) outline.push(left[i] as number, left[i + 1] as number);
  for (let i = right.length - 2; i >= 0; i -= 2)
    outline.push(right[i] as number, right[i + 1] as number);
  void color;
  return cutPaper(polygon(outline), { seed, jitter: 1.5, facets: 60 });
}

/** 椰子の葉 1 枚：ぎざぎざに切り込んだ細長い葉（原点が付け根、+x へ伸びる） */
export function frond(length: number, width: number, seed: number, droop = 0.35): PaperPath {
  const n = 9;
  const top: number[] = [];
  const bot: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = length * u;
    const y = Math.sin(u * Math.PI * 0.9) * -width * 0.3 + u * u * length * droop;
    const w = width * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.08)) * 0.5;
    // 切り込み：上下の縁を交互に深く切る
    const cutIn = i % 2 === 0 ? 1 : 0.45;
    top.push(x, y - w * cutIn);
    bot.push(x + length * 0.03, y + w * (i % 2 === 0 ? 0.45 : 1));
  }
  const outline: number[] = [0, 0, ...top];
  for (let i = bot.length - 2; i >= 0; i -= 2) outline.push(bot[i] as number, bot[i + 1] as number);
  return cutPaper(polygon(outline), { seed, jitter: 1.2 });
}

// ---------------------------------------------------------------------------
// 岩・流木・前景の葉

export function rock(w: number, h: number, seed: number): PaperPath {
  const r = rng(seed);
  const n = 7;
  const p: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.PI + (i / (n - 1)) * Math.PI;
    const k = 0.82 + r() * 0.22;
    p.push(Math.cos(a) * w * 0.5 * k, Math.sin(a) * h * k);
  }
  p.push(w * 0.52, 0, -w * 0.52, 0);
  return cutPaper(polygon(p), { seed, jitter: 2 });
}

/** 画面の端から入りこむ大きな葉（原点が付け根） */
export function bigLeaf(length: number, width: number, seed: number): PaperPath {
  const n = 7;
  const p: number[] = [0, 0];
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const w = width * Math.sin(Math.PI * u) * 0.5;
    p.push(length * u, -w - (i % 2 === 0 ? 0 : 14));
  }
  for (let i = n - 1; i >= 1; i--) {
    const u = i / n;
    const w = width * Math.sin(Math.PI * u) * 0.5;
    p.push(length * u + 10, w + (i % 2 === 1 ? 0 : 14));
  }
  return cutPaper(polygon(p), { seed, jitter: 1.5 });
}

// ---------------------------------------------------------------------------
// 写真の板：持ち主の服の色の板に、切り抜いたスナップをテープで留める

/** テープ（半透明の紙。両端はぎざぎざに切る） */
export function tapePath(w: number, h: number): PaperPath {
  const z = 5;
  return cutPaper(
    polygon([
      -w / 2,
      -h / 2,
      w / 2,
      -h / 2,
      w / 2 - z,
      -h / 4,
      w / 2,
      0,
      w / 2 - z,
      h / 4,
      w / 2,
      h / 2,
      -w / 2,
      h / 2,
      -w / 2 + z,
      h / 4,
      -w / 2,
      0,
      -w / 2 + z,
      -h / 4,
    ]),
    { seed: hash(w, h), jitter: 0.5 },
  );
}
export const TAPE: Material = ink('rgba(246, 226, 168, 0.82)');

/** スナップの描き方：硬い影 → 生成りの縁 → 窓で切り抜いた写真。cut < 1 のあいだは、まだ切っていない四角が残る */
export const snapStyle: PhotoStyle = {
  draw(ctx, photo, state) {
    const outer = state.path2d(photo.outer);
    const [lx, ly] = state.worldVectorToLocal(SHADOW.dx, SHADOW.dy);
    const W = photo.width + photo.border * 2 + 40;
    const H = photo.height + photo.border * 2 + 40;
    const raw = 1 - photo.cut;
    // 影
    ctx.save();
    ctx.translate(lx, ly);
    ctx.fillStyle = SHADOW.color;
    ctx.fill(outer, 'evenodd');
    if (raw > 0) {
      ctx.save();
      wedgeClip(ctx, photo.cut, W, H);
      ctx.fillRect(-W / 2, -H / 2, W, H);
      ctx.restore();
    }
    ctx.restore();
    // まだ切っていない四角（白い余白つきの印画紙）
    if (raw > 0) {
      ctx.save();
      wedgeClip(ctx, photo.cut, W, H);
      ctx.fillStyle = '#fbf6ea';
      ctx.fillRect(-W / 2, -H / 2, W, H);
      ctx.beginPath();
      ctx.rect(-photo.width / 2 - 14, -photo.height / 2 - 14, photo.width + 28, photo.height + 28);
      ctx.clip();
      drawImage(ctx, photo);
      ctx.restore();
    }
    // 切った形
    ctx.fillStyle = '#fbf3e2';
    ctx.fill(outer, 'evenodd');
    ctx.save();
    ctx.clip(state.path2d(photo.window), 'evenodd');
    drawImage(ctx, photo);
    ctx.restore();
  },
};

/** 中心から、角度 cut·2π より先の扇形で切る（はさみがまだ通っていない所） */
function wedgeClip(ctx: CanvasRenderingContext2D, cutAmount: number, W: number, H: number) {
  const R = Math.hypot(W, H);
  const a0 = -Math.PI / 2 + cutAmount * Math.PI * 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, R, a0, -Math.PI / 2 + Math.PI * 2);
  ctx.closePath();
  ctx.clip();
}

function drawImage(ctx: CanvasRenderingContext2D, photo: PhotoItem) {
  const img = photo.image as HTMLImageElement | null;
  if (!img || !img.naturalWidth) {
    ctx.fillStyle = '#9a958c';
    ctx.fillRect(-photo.width / 2, -photo.height / 2, photo.width, photo.height);
    return;
  }
  const s = Math.max(photo.width / img.naturalWidth, photo.height / img.naturalHeight);
  // 少しだけ暖色に寄せる（色紙の中でなじむように）
  ctx.drawImage(
    img,
    (-img.naturalWidth * s) / 2,
    (-img.naturalHeight * s) / 2,
    img.naturalWidth * s,
    img.naturalHeight * s,
  );
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(255, 236, 205, 0.35)';
  ctx.fillRect(-photo.width / 2, -photo.height / 2, photo.width, photo.height);
  ctx.restore();
}

/** スナップ（写真を切り抜いたもの） */
export function snapshot(
  image: HTMLImageElement | null,
  w: number,
  h: number,
  seed: number,
): PhotoItem {
  const p = new PhotoItem({
    image,
    width: w,
    height: h,
    border: 14,
    seed,
    jitter: 2.2,
    style: snapStyle,
  });
  p.interactive = false;
  return p;
}

export interface BoardOptions {
  /** 写真の大きさ（窓） */
  w: number;
  h: number;
  /** 板の色（持ち主の服の色） */
  color: string;
  seed: number;
  /** 持ち主の名前（小さな札） */
  name?: string;
  /** 柄（棒）をつける長さ。0 でなし */
  stick?: number;
}

/**
 * 写真の板。空のときは、はさみの切り取り線（点線）と、待っているテープ 2 枚。
 * 写真は board.snapSlot に入れる。
 */
export class Board extends Group {
  readonly slot: Group;
  readonly empty: Group;
  readonly tapes: Shape[] = [];
  readonly w: number;
  readonly h: number;

  constructor(o: BoardOptions) {
    super('board');
    this.w = o.w;
    this.h = o.h;
    const W = o.w + 56;
    const H = o.h + 64;
    if (o.stick) {
      this.add(
        new Shape(
          snip(
            pts(-9, H / 2 - 20, 9, H / 2 - 20, 10, H / 2 + o.stick, -10, H / 2 + o.stick),
            hash(o.seed, 'stick'),
          ),
          cut('#8a5a34'),
        ),
      ).set({ z: -2 });
    }
    this.add(
      new Shape(snip(roundRect(W, H), hash(o.seed, 'board'), { step: 40 }), cut(o.color)),
    ).set({ z: -1 });
    // 空の枠：切り取り線（点線の四角）
    this.empty = this.add(new Group('empty'));
    const dash = material((ctx) => {
      ctx.save();
      ctx.setLineDash([22, 16]);
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(251, 243, 226, 0.95)';
      ctx.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
      ctx.restore();
    });
    const inner = this.empty.add(
      new Shape(
        snip(roundRect(o.w, o.h), hash(o.seed, 'inner'), { step: 40 }),
        cut(darken(o.color), { shadow: false }),
      ),
    );
    inner.z = 0;
    this.empty
      .add(new Shape(cutPaper(roundRect(o.w, o.h), { seed: 1, jitter: 0 }), dash))
      .set({ z: 1 });
    this.slot = this.add(new Group('slot'));
    this.slot.z = 2;
    // テープ（左上と右上）
    for (const [i, x] of [-1, 1].entries()) {
      const t = this.add(new Shape(tapePath(92, 34), TAPE, `tape${i}`));
      t.set({ x: x * (o.w / 2 - 6), y: -o.h / 2 - 2, rotation: x * 0.6, z: 3 });
      this.tapes.push(t);
    }
    if (o.name) {
      const tag = this.add(new Group('name'));
      tag.add(new TextBlock(o.name, nameSmall, { anchorX: 0.5, anchorY: 0.5 }));
      tag
        .add(
          new Shape(
            snip(roundRect(Math.max(110, o.name.length * 30 + 40), 46), hash(o.seed, 'tag'), {
              step: 22,
            }),
            cut(PAPER.cream),
          ),
        )
        .set({ z: -1 });
      tag.set({ x: o.w / 2 - 50, y: H / 2 - 6, rotation: -0.06, z: 4 });
    }
  }
}

const nameSmall: TextStyle = { ...styles.name, size: 32 };

const darken = (c: string) => darker(c, 0.84);

/** 札（要求）：生成りの紙に文字。紐で吊るす穴つき */
export function requestTag(text: string, seed: number): Group {
  const g = new Group('request');
  const tb = g.add(new TextBlock(text, styles.request, { anchorX: 0.5, anchorY: 0.5 }));
  const m = tb.measure();
  const w = Math.max(300, m.boxWidth + 70);
  const h = m.height + 56;
  g.add(
    new Shape(
      snip(
        pts(
          -w / 2 + 24,
          -h / 2,
          w / 2 - 24,
          -h / 2,
          w / 2,
          -h / 2 + 24,
          w / 2,
          h / 2,
          -w / 2,
          h / 2,
          -w / 2,
          -h / 2 + 24,
        ),
        seed,
        { step: 40 },
      ),
      cut(PAPER.cream),
    ),
  ).set({ z: -1 });
  // 紐の穴
  g.add(new Shape(snip(roundRect(16, 16), seed + 1), ink(PAPER.brick))).set({ y: -h / 2 + 18 });
  return g;
}

/** はさみ（切る演出の小物） */
export function scissors(seed: number): Group {
  const g = new Group('scissors');
  const blade = (s: number) =>
    snip(pts(0, -6, 92, -3, 100, 0, 92, 4, 0, 6), hash(seed, 'blade', s), { jitter: 0.5 });
  const ring = () => ({
    kind: 'path' as const,
    path: {
      contours: [
        [-56, -24, -16, -24, -8, -8, -16, 10, -56, 10, -66, -8],
        [-48, -14, -22, -14, -18, -6, -22, 2, -48, 2, -54, -6],
      ],
    },
  });
  g.add(new Shape(blade(0), cut('#d9d2c2'))).set({ rotation: -0.25 });
  g.add(new Shape(blade(1), cut('#ece6d8'))).set({ rotation: 0.25 });
  g.add(new Shape(snip(ring(), hash(seed, 'r1')), cut(PAPER.coral))).set({ rotation: -0.25 });
  g.add(new Shape(snip(ring(), hash(seed, 'r2')), cut(PAPER.coral))).set({
    rotation: 0.25,
    scaleY: -1,
  });
  return g;
}

/** 紐（細い紙の帯） */
export function string(x0: number, y0: number, x1: number, y1: number, seed: number): Shape {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const s = new Shape(cutPaper(roundRect(len, 5), { seed, jitter: 0.4 }), ink('#6a4a3a'));
  s.set({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, rotation: Math.atan2(dy, dx) });
  return s;
}

export { INK };
