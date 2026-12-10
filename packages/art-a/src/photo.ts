// 写真：ちぎって貼った和紙の紙片として入る。
// 縁は白い繊維（ちぎり縁）、写真の中身は少しだけ和紙の色になじませる。
// cut（0..1）が 1 未満の間は、まわりの余白の紙がちぎれて離れていく（切られる演出）。

import {
  drawPhotoImage,
  PhotoItem,
  type DrawState,
  type PaperPath,
  type PhotoStyle,
} from '@yoribi/stage';
import { WASHI } from './palette.ts';
import { fromPoints, type Pt } from './shapes.ts';
import { sheetFor, washiEdges, type WashiOptions } from './washi.ts';

const RIM: WashiOptions = {
  fill: '#f8f1e2',
  rough: 10,
  rim: 10,
  mottle: 0.4,
  fibers: 0.4,
};

/** 余白の紙（ちぎられる前の、四角い紙の外まわり） */
const margins = new WeakMap<PaperPath, PaperPath>();
function marginOf(photo: PhotoItem): PaperPath {
  let m = margins.get(photo.window);
  if (!m) {
    const w = photo.width / 2 + 34;
    const h = photo.height / 2 + 34;
    const outer: Pt[] = [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ];
    const inner = fromPoints(outer).contours[0] ?? [];
    m = { contours: [inner] };
    margins.set(photo.window, m);
  }
  return m;
}

export const tornPhotoStyle: PhotoStyle = {
  draw(ctx: CanvasRenderingContext2D, photo: PhotoItem, s: DrawState) {
    const seed = s.seed;
    const cut = photo.cut;
    if (cut < 1) {
      // ちぎられる前の四角い紙（余白）。cut が進むと外へずれて薄くなる
      const m = marginOf(photo);
      const e = washiEdges(photo.window, RIM, seed);
      ctx.save();
      const k = 1 + cut * 0.25;
      ctx.globalAlpha *= Math.max(0, 1 - cut * 1.1);
      ctx.scale(k, k);
      ctx.fillStyle = WASHI.kinari;
      const p = new Path2D();
      p.addPath(s.path2d(m));
      p.addPath(s.path2d(e.rim));
      ctx.fill(p, 'evenodd');
      ctx.restore();
    }
    const sh = sheetFor(photo.window, RIM, { ...s, seed } as DrawState);
    ctx.drawImage(sh.canvas, sh.x, sh.y, sh.w, sh.h);
    ctx.save();
    ctx.clip(s.path2d(sh.body), 'evenodd');
    drawPhotoImage(ctx, photo);
    // 和紙に刷ったように、ごく薄く紙の色を掛ける
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(244, 226, 196, 0.35)';
    ctx.fillRect(-photo.width, -photo.height, photo.width * 2, photo.height * 2);
    ctx.restore();
  },
};

export function tornPhoto(
  image: CanvasImageSource,
  width: number,
  height: number,
  seed: number,
  name = 'photo',
): PhotoItem {
  const p = new PhotoItem({
    image,
    width,
    height,
    seed,
    jitter: 0,
    border: 0,
    style: tornPhotoStyle,
    name,
  });
  p.interactive = false;
  return p;
}
