// 見本画面（/lab/style-a）の中身。指定の読み取りは見本画面の側（labkit）で行い、ここには結果を渡す。
//
//   scene=cast|day1|day1-after|day2|night|night-wide
//   scene=day1&progress=0.5      めくりの途中
//   demo=flick|place|night       台本つきの再生（終わると 1 秒ほど止まって、繰り返す）
//   指定なし                       場面 1。上へフリックで場面 2。空の枠を押すと写真を置く演出

import { loadFontFor, type Stage, type StageQuery } from '@yoribi/stage';
import { CAST } from './cast.ts';
import { buildCastSheet } from './cast-sheet.ts';
import { allTexts, STYLE } from './text.ts';

export interface StylePhotos {
  amara: CanvasImageSource;
  luka: CanvasImageSource;
  futa: CanvasImageSource;
}

export interface StyleALab {
  /** 描く前に待つもの（フォント） */
  ready: Promise<unknown>;
  /** 片付け（入力を外す） */
  dispose: () => void;
}

export function fontsReady(): Promise<unknown> {
  const texts = allTexts(CAST.map((c) => c.name));
  const styles = Object.values(STYLE);
  return Promise.all(styles.flatMap((s) => texts.map((t) => loadFontFor(s, t))));
}

export function mountStyleA(
  stage: Stage,
  q: StageQuery,
  photos: StylePhotos,
  canvas: HTMLCanvasElement,
): StyleALab {
  const seed = q.seed ?? 1;
  const scene = q.params.get('scene') ?? '';
  const disposers: (() => void)[] = [];
  void photos;
  void canvas;
  if (scene === 'cast') {
    buildCastSheet(stage, seed);
  } else {
    buildCastSheet(stage, seed);
  }
  return {
    ready: fontsReady(),
    dispose: () => disposers.forEach((d) => d()),
  };
}
