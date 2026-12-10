// 見本画面の中身：指定（scene・demo・progress）から場面を組み立てる。
// 見本画面のファイル（apps/web/src/lab/style-c.tsx）は、これを呼んで runLab に渡すだけ。
//
//   指定なし                    場面 1（昼）。上へフリックで場面 2 へ。ふうたの空の枠を押すと写真が入る
//   scene=cast|day1|day1-after|day2|night|night-wide|inks
//   scene=day1&progress=0.5     めくりの途中
//   demo=flick|place|night      台本つきの再生（終わったら少し止まって、くり返す）

import { loadFontFor, Pager, type Stage, type StageQuery, type TextBlock } from '@yoribi/stage';
import amaraUrl from '../../../fixtures/photos/trunk-harvest.jpg';
import lucaUrl from '../../../fixtures/photos/sweet-potatoes.jpg';
import futaUrl from '../../../fixtures/photos/cherry-tomatoes.jpg';
import { buildCast, buildInks } from './cast.ts';
import { FIGURE_SETTINGS } from './figure.ts';
import { addDayPersistent, dayPages, replayFlick, type DayContext } from './day.ts';
import { PAPER } from './inks.ts';
import { buildNight, type NightMode } from './night.ts';
import { allTexts } from './text.ts';

export interface Mounted {
  /** 描く前に待つもの（フォント、写真） */
  before: Promise<unknown>;
  /** 片付け（入力と時計。stage.destroy は runLab が呼ぶ） */
  dispose: () => void;
  report: () => Record<string, unknown>;
}

/** Stage の生成に渡す色。 */
export const STAGE_COLORS = { paper: PAPER, background: PAPER } as const;

/** 写真を置く演出の 1 周（ms）。置き始めは周の 600ms 後 */
export const PLACE_PERIOD = 5000;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`画像を読めない: ${url}`));
    img.src = url;
  });
}

export function mountStyleC(stage: Stage, canvas: HTMLCanvasElement, q: StageQuery): Mounted {
  const p = q.params;
  const scene = p.get('scene') ?? '';
  const demo = p.get('demo') ?? '';
  const seed = q.seed ?? 1;
  FIGURE_SETTINGS.cheeks = p.get('cheeks') === '1';
  const fonts = Promise.all(allTexts().map((x) => loadFontFor(x.style, x.text)));
  const afterTexts = (texts: TextBlock[]) =>
    fonts.then(() => Promise.all(texts.map((t) => t.whenReady())));

  if (scene === 'inks') {
    buildInks(stage, seed);
    return { before: fonts, dispose: () => {}, report: () => ({ scene }) };
  }
  if (scene === 'cast') {
    const texts = buildCast(stage, seed);
    return { before: afterTexts(texts), dispose: () => {}, report: () => ({ scene }) };
  }
  if (scene === 'night' || scene === 'night-wide' || demo === 'night') {
    const mode: NightMode = demo === 'night' ? 'demo' : scene === 'night-wide' ? 'wide' : 'still';
    const n = buildNight(stage, seed, mode);
    return {
      before: afterTexts(n.texts),
      dispose: () => {},
      report: () => ({ scene: 'night', mode }),
    };
  }

  // 昼
  const ctx: DayContext = {
    seed,
    photos: { amara: null, luca: null, futa: null },
    place: { start: scene === 'day1-after' ? -1e7 : null },
    texts: [],
    emptyFrame: { node: null },
  };
  const images = Promise.all([loadImage(amaraUrl), loadImage(lucaUrl), loadImage(futaUrl)]).then(
    ([a, l, f]) => {
      ctx.photos.amara = a;
      ctx.photos.luca = l;
      ctx.photos.futa = f;
    },
  );
  const pages = dayPages(ctx);
  let pager: Pager | null = null;
  let detach = () => {};
  const ready = Promise.all([fonts, images]).then(() => {
    pager = new Pager(stage, { pages, start: scene === 'day2' ? 1 : 0 });
    addDayPersistent(pager, seed);
    const pg = pager;
    const progress = p.get('progress');
    if (demo === 'flick') {
      stage.onFrame = (t) => replayFlick(pg, t);
    } else if (demo === 'place') {
      stage.onFrame = (t) => {
        ctx.place.start = Math.floor(t / PLACE_PERIOD) * PLACE_PERIOD + 600;
        pg.update(t);
      };
    } else {
      if (progress !== null && progress !== '') pg.setProgress(Number(progress));
      stage.onFrame = (t) => pg.update(t);
      if (scene === '' && !q.freeze) {
        detach = pg.attach(canvas);
        pg.onTap = (x, y, t) => {
          const f = ctx.emptyFrame.node;
          if (!f || ctx.place.start !== null || Math.round(pg.progress) !== 0) return;
          const [lx, ly] = f.toLocal(x, y);
          if (Math.abs(lx) < 200 && Math.abs(ly) < 230) ctx.place.start = t;
        };
      }
    }
    // 作った層の文字（帯・札・名前）の読み込みを待つ
    stage.renderAt(q.t ?? 0);
    return Promise.all(ctx.texts.map((t) => t.whenReady()));
  });
  return {
    before: ready,
    dispose: () => detach(),
    report: () => ({ scene: scene || 'day', demo, progress: pager?.progress ?? null }),
  };
}
