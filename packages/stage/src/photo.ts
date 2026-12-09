// 写真の部品（PhotoItem）。
//
// 画像を紙切りの多角形で切り抜き、台紙（縁）と影をつけて置く。
// 描き方は PhotoStyle で差し替えられる。切り抜かれる演出などは、絵柄の側が
// style と flyIn の onProgress フックで足す（エンジンは cut の値を運ぶだけ）。

import { ease as easing, type Ease } from './anim.ts';
import { cutPaper, roundRect } from './cut.ts';
import { clamp, lerp, type Rect } from './math.ts';
import { hardShadow, type DrawState, type Material } from './material.ts';
import { Node } from './node.ts';
import { pathContains, type PaperPath } from './path.ts';

export type Orientation = 0 | 90 | 180 | 270;

export interface PhotoOptions {
  image: CanvasImageSource | null;
  /** 写真の見える部分の大きさ（設計空間の単位） */
  width: number;
  height: number;
  /** 台紙の縁の幅。既定は短辺の 6% */
  border?: number;
  /** 切り抜きの形の seed */
  seed: number;
  /** はさみの不揃いさ（cutPaper の jitter）。既定は自動 */
  jitter?: number;
  /** 画像の向き（撮ったときの向きを直す）。時計回りの度 */
  orientation?: Orientation;
  /** 台紙の素材。既定は白い紙に硬い影 */
  backing?: Material;
  /** 描き方。既定は defaultPhotoStyle */
  style?: PhotoStyle;
  name?: string;
}

export interface PhotoStyle {
  /** ctx は PhotoItem のローカル座標（写真の中心が原点） */
  draw(ctx: CanvasRenderingContext2D, photo: PhotoItem, state: DrawState): void;
}

/** 位置と姿。flyIn の始まりと終わりに使う。 */
export interface Placement {
  x: number;
  y: number;
  /** ラジアン */
  rotation?: number;
  scale?: number;
}

export interface FlyInOptions {
  /** 始まりの時刻（ms）。省略時は PhotoItem の最後の時刻 */
  start?: number;
  delay?: number;
  ease?: Ease;
  /** 途中で上へふくらむ高さ（単位）。既定 0 */
  arc?: number;
  /**
   * 進み具合 p（0..1）が変わるたびに呼ばれる。絵柄の側が「切り抜かれる」演出を足す場所。
   * 例：p < 0.3 のあいだ photo.cut を 0→1 に進める。
   */
  onProgress?: (photo: PhotoItem, p: number, t: number) => void;
}

export class PhotoItem extends Node {
  image: CanvasImageSource | null;
  readonly width: number;
  readonly height: number;
  readonly border: number;
  orientation: Orientation;
  backing: Material;
  style: PhotoStyle;
  /** 写真の窓（切り抜いた形） */
  readonly window: PaperPath;
  /** 台紙の外形 */
  readonly outer: PaperPath;
  /** 切り抜きの進み具合 0..1（演出用。既定 1＝切り終わっている）。描き方が読む */
  cut = 1;
  /** flyIn の進み具合 0..1（読むだけ） */
  flight = 1;

  constructor(o: PhotoOptions) {
    super(o.name ?? 'photo');
    this.image = o.image;
    this.width = o.width;
    this.height = o.height;
    this.border = o.border ?? Math.min(o.width, o.height) * 0.06;
    this.orientation = o.orientation ?? 0;
    this.backing =
      o.backing ?? hardShadow({ fill: '#f4f1ea', shadow: 'rgba(40,36,30,0.35)', dx: 5, dy: 7 });
    this.style = o.style ?? defaultPhotoStyle;
    const j = o.jitter === undefined ? {} : { jitter: o.jitter };
    this.window = cutPaper(roundRect(o.width, o.height, 2), { seed: o.seed, ...j });
    this.outer = cutPaper(roundRect(o.width + this.border * 2, o.height + this.border * 2, 3), {
      seed: o.seed + 1,
      ...j,
    });
    this.interactive = true;
  }

  override drawSelf(ctx: CanvasRenderingContext2D, state: DrawState): void {
    this.style.draw(ctx, this, state);
  }

  override localBounds(): Rect {
    const w = this.width + this.border * 2;
    const h = this.height + this.border * 2;
    const pad = this.backing.pad ?? 0;
    return { x: -w / 2 - pad, y: -h / 2 - pad, width: w + pad * 2, height: h + pad * 2 };
  }

  override hitTest(x: number, y: number): boolean {
    return pathContains(this.outer, x, y);
  }

  /**
   * 場面の外（from）から枠（to）へ入る。duration は ms。
   * 時刻の関数として登録するので、seek しても同じ時刻なら同じ位置になる。戻り値を呼ぶと外れる。
   */
  flyIn(from: Placement, to: Placement, duration: number, opts: FlyInOptions = {}): () => void {
    const start = (opts.start ?? this.time) + (opts.delay ?? 0);
    const e = opts.ease ?? easing.outCubic;
    const arc = opts.arc ?? 0;
    return this.animate((node, t) => {
      const p = clamp((t - start) / Math.max(1e-6, duration), 0, 1);
      const u = e(p);
      node.x = lerp(from.x, to.x, u);
      node.y = lerp(from.y, to.y, u) - arc * Math.sin(Math.PI * p);
      node.rotation = lerp(from.rotation ?? 0, to.rotation ?? 0, u);
      const s = lerp(from.scale ?? 1, to.scale ?? 1, u);
      node.scaleX = s;
      node.scaleY = s;
      this.flight = p;
      opts.onProgress?.(this, p, t);
    });
  }
}

/** 画像の自然な大きさ。 */
function sizeOf(img: CanvasImageSource): [number, number] {
  if ('naturalWidth' in img && img.naturalWidth) return [img.naturalWidth, img.naturalHeight];
  if ('videoWidth' in img && img.videoWidth) return [img.videoWidth, img.videoHeight];
  const w = (img as { width: number | SVGAnimatedLength }).width;
  const h = (img as { height: number | SVGAnimatedLength }).height;
  return [typeof w === 'number' ? w : w.baseVal.value, typeof h === 'number' ? h : h.baseVal.value];
}

/** 写真を窓いっぱいに（はみ出しは切って）描く。向きも直す。窓での切り抜きは呼ぶ側で。 */
export function drawPhotoImage(ctx: CanvasRenderingContext2D, photo: PhotoItem): void {
  const img = photo.image;
  if (!img) {
    ctx.fillStyle = '#9a958c';
    ctx.fillRect(-photo.width / 2, -photo.height / 2, photo.width, photo.height);
    return;
  }
  const [iw, ih] = sizeOf(img);
  const turned = photo.orientation === 90 || photo.orientation === 270;
  const fw = turned ? photo.height : photo.width;
  const fh = turned ? photo.width : photo.height;
  const s = Math.max(fw / iw, fh / ih);
  ctx.save();
  ctx.rotate((photo.orientation * Math.PI) / 180);
  ctx.drawImage(img, (-iw * s) / 2, (-ih * s) / 2, iw * s, ih * s);
  ctx.restore();
}

/** 既定の描き方：台紙（素材）→ 窓で切り抜いた写真。 */
export const defaultPhotoStyle: PhotoStyle = {
  draw(ctx, photo, state) {
    ctx.save();
    photo.backing.draw(ctx, photo.outer, state);
    ctx.restore();
    ctx.save();
    ctx.clip(state.path2d(photo.window), 'evenodd');
    drawPhotoImage(ctx, photo);
    ctx.restore();
  },
};
