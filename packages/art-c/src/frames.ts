// 写真と枠。写真は刷り色の調子に寄せる（薄い色かぶりと、インクの載らない白い点）。
// 枠は木の額（刷り色の掛け合わせの黄土）。空の枠は、白い紙に山吹の斜線（まだ刷られていない紙）。

import {
  drawPhotoImage,
  Group,
  paperPath,
  PhotoItem,
  roundRect,
  Shape,
  TextBlock,
  hash,
  type PhotoStyle,
} from '@yoribi/stage';
import { INKS, PAPER, print, speckFill } from './inks.ts';
import { carve } from './shapes.ts';
import { nameStyle } from './text.ts';

/** 写真の描き方：窓で切り抜く → 色かぶり（桃と山吹を薄く乗算）→ 白い点。cut（0..1）で左から切り出す。 */
export const printPhotoStyle: PhotoStyle = {
  draw(ctx, photo, s) {
    const w = photo.width;
    const h = photo.height;
    ctx.save();
    if (photo.cut < 1) {
      // はさみが左から右へ進む：切れた所までを見せる
      const x = -w / 2 - 10 + (w + 20) * photo.cut;
      ctx.beginPath();
      ctx.rect(-w / 2 - 20, -h / 2 - 20, x + w / 2 + 20, h + 40);
      ctx.clip();
    }
    ctx.clip(s.path2d(photo.window), 'evenodd');
    drawPhotoImage(ctx, photo);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = INKS.K;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = INKS.Y;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.75;
    const sp = speckFill(ctx, s);
    if (sp) {
      ctx.fillStyle = sp;
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  },
};

export interface FrameOptions {
  /** 写真の見える大きさ */
  width: number;
  height: number;
  seed: number;
  /** 持ち主の名前（枠の下の桟に白く抜く）。なければ書かない */
  owner?: string;
  image?: CanvasImageSource | null;
  /** 原点の位置：'top'（吊るす・掛ける。上の真ん中）か 'center' */
  anchor?: 'top' | 'center';
  name?: string;
}

export interface Frame {
  group: Group;
  /** 写真（空の枠では、あとから image を入れる） */
  photo: PhotoItem;
  /** 空の印（斜線の紙） */
  blank: Shape;
  /** 名前（なければ null） */
  label: TextBlock | null;
  outerW: number;
  outerH: number;
}

const SIDE = 22;
const BOTTOM = 54;

/** 木の額に入った写真（または空の額）。 */
export function makeFrame(o: FrameOptions): Frame {
  const g = new Group(o.name ?? 'frame');
  const W = o.width + SIDE * 2;
  const H = o.height + SIDE + (o.owner ? BOTTOM : SIDE);
  const top = o.anchor === 'top' ? 0 : -H / 2;
  const cy = top + SIDE + o.height / 2; // 写真の中心
  const outer = carve(roundRect(W, H, 6, 0, top + H / 2), hash(o.seed, 'outer'), { amp: 1.4 });
  const inner = carve(roundRect(o.width, o.height, 2, 0, cy), hash(o.seed, 'inner'), { amp: 1 });
  const wood = g.add(
    new Shape(
      paperPath(...outer.contours, ...inner.contours),
      print(
        [
          { ink: 'Y', a: 0.85 },
          { ink: 'R', a: 0.42 },
          { ink: 'N', a: 0.12 },
          { ink: 'R', a: 0.35, pattern: { kind: 'stripesH', spacing: 13, width: 4 } },
        ],
        { base: 'over' },
      ),
      'wood',
    ),
  );
  wood.z = 2;
  const blank = g.add(
    new Shape(
      inner,
      print([{ ink: 'Y', a: 0.55, pattern: { kind: 'diag', spacing: 26, width: 9 } }], {
        base: 'over',
      }),
      'blank',
    ),
  );
  blank.z = 0;
  const photo = new PhotoItem({
    image: o.image ?? null,
    width: o.width,
    height: o.height,
    seed: hash(o.seed, 'photo'),
    jitter: 0.6,
    style: printPhotoStyle,
    name: 'photo',
  });
  photo.interactive = false;
  photo.set({ y: cy, z: 1 });
  photo.visible = !!o.image;
  g.add(photo);
  let label: TextBlock | null = null;
  if (o.owner) {
    label = g.add(
      new TextBlock(
        o.owner,
        { ...nameStyle, color: PAPER },
        { anchorX: 0.5, anchorY: 0.5, name: 'owner' },
      ),
    );
    label.set({ y: top + H - BOTTOM / 2 - 2, z: 3 });
  }
  return { group: g, photo, blank, label, outerW: W, outerH: H };
}

/** 吊るす紐（2 本、額の上の角から 1 点へ）。 */
export function hangCord(frame: Frame, seed: number, height = 70): Shape {
  const w = frame.outerW / 2 - 18;
  const d = `M ${-w - 3} 4 L ${-2} ${-height} L 2 ${-height} L ${w + 3} 4 L ${w - 3} 4 L 0 ${-height + 8} L ${-w + 3} 4 Z`;
  const s = new Shape(
    carve(d, hash(seed, 'cord'), { amp: 0.6, step: 4 }),
    print([{ ink: 'N', a: 0.75 }]),
    'cord',
  );
  s.z = -1;
  return s;
}
