// 設計空間と画面の対応。
//
// 設計空間は 1080×1920（9:16）。これは「必ず全部が見える範囲（安全域）」。
// - 9:16 より縦長の画面（スマホの縦持ち）：幅に合わせる（contain）。上下に余った部分には、
//   安全域の外の絵（はみ出し）がそのまま見える。帯は出さない。
//   例：390×844 なら拡縮 390/1080、見える範囲は 1080×約 2337（上下に約 208 ずつはみ出しが見える）。
// - 9:16 より横に広い画面：高さに合わせ、ステージを中央に置く。左右は紙の色で埋める。
//
// 絵の側は visible（いま見えている設計空間の矩形）を見て、はみ出しをどこまで描くか決められる。
// 目安：背景は安全域の上下に 240 以上、描いておく（9:21 の画面まで足りる）。

import type { Rect } from './math.ts';

export const DESIGN_WIDTH = 1080;
export const DESIGN_HEIGHT = 1920;

export interface Viewport {
  /** 画面（CSS 画素）の大きさ */
  cssWidth: number;
  cssHeight: number;
  /** 設計空間 1 単位が何 CSS 画素か */
  scale: number;
  /** 設計空間の原点 (0, 0) の、画面での位置（CSS 画素） */
  offsetX: number;
  offsetY: number;
  /** ステージを描く画面の範囲（CSS 画素）。この外は紙の色 */
  stage: Rect;
  /** いま見えている設計空間の矩形（安全域の外も含む） */
  visible: Rect;
}

export function computeViewport(
  cssWidth: number,
  cssHeight: number,
  design: { width: number; height: number } = { width: DESIGN_WIDTH, height: DESIGN_HEIGHT },
): Viewport {
  const w = Math.max(1, cssWidth);
  const h = Math.max(1, cssHeight);
  if (w / h <= design.width / design.height) {
    // 縦長：幅に合わせ、上下のはみ出しを見せる
    const scale = w / design.width;
    const offsetY = (h - design.height * scale) / 2;
    return {
      cssWidth: w,
      cssHeight: h,
      scale,
      offsetX: 0,
      offsetY,
      stage: { x: 0, y: 0, width: w, height: h },
      visible: { x: 0, y: -offsetY / scale, width: design.width, height: h / scale },
    };
  }
  // 横長：高さに合わせ、中央に置く。左右は紙の色
  const scale = h / design.height;
  const sw = design.width * scale;
  const offsetX = (w - sw) / 2;
  return {
    cssWidth: w,
    cssHeight: h,
    scale,
    offsetX,
    offsetY: 0,
    stage: { x: offsetX, y: 0, width: sw, height: h },
    visible: { x: 0, y: 0, width: design.width, height: design.height },
  };
}

/** 画面（CSS 画素）→ 設計空間 */
export function screenToDesign(vp: Viewport, x: number, y: number): [number, number] {
  return [(x - vp.offsetX) / vp.scale, (y - vp.offsetY) / vp.scale];
}

/** 設計空間 → 画面（CSS 画素） */
export function designToScreen(vp: Viewport, x: number, y: number): [number, number] {
  return [x * vp.scale + vp.offsetX, y * vp.scale + vp.offsetY];
}
