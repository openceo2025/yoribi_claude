// 見本画面の中身（/lab/style-b）。入口の style-b.tsx は Stage を作ってこれを呼ぶだけ。
//
//   ?scene=cast|day1|day1-after|day2|night|night-wide
//   ?scene=day1&progress=0.5   場面 1 から 2 へのめくりの途中
//   ?demo=flick|place|night    台本つきの再生（周期で繰り返す）
//   指定なし                    場面 1 から。上フリックで場面 2 へ。空の枠を押すと写真を置く演出

import { loadFontFor, type Stage, type StageQuery } from '@yoribi/stage';
import { CAST } from './cast.ts';
import { buildCast } from './scenes/cast.ts';
import { allText, styles } from './text.ts';

export interface StyleBAssets {
  /** 写真の URL（fixtures/photos。入口の側で import する） */
  photos: { amara: string; luca: string; futa: string };
}

export interface StyleBMount {
  /** 描く前に待つもの（フォントと画像） */
  before: Promise<unknown>;
  /** 片付け（入力の取り外しなど。stage.destroy は runLab が呼ぶ） */
  dispose: () => void;
  report: () => Record<string, unknown>;
}

export const STYLE_B_PAPER = '#f4e8d0';

export function mountStyleB(
  stage: Stage,
  q: StageQuery,
  canvas: HTMLCanvasElement,
  assets: StyleBAssets,
): StyleBMount {
  void canvas;
  void assets;
  const scene = q.params.get('scene') ?? 'cast';
  const fonts = Promise.all(
    allText(CAST.map((c) => c.name)).flatMap((s) =>
      Object.values(styles).map((st) => loadFontFor(st, s)),
    ),
  );
  buildCast(stage);
  return { before: fonts, dispose: () => {}, report: () => ({ scene }) };
}
