// 見本画面の中身（/lab/style-b）。入口の style-b.tsx は Stage を作ってこれを呼ぶだけ。
//
//   ?scene=cast|day1|day1-after|day2|night|night-wide
//   ?scene=day1&progress=0.5   場面 1 から 2 へのめくりの途中
//   ?demo=flick|place|night    台本つきの再生（周期で繰り返す。終わって約 1 秒止まってから最初へ）
//   指定なし                    場面 1 から。上フリックで場面 2 へ。空の枠を押すと写真を置く演出
//
// 絵は時刻 t だけで決まる（台本の入力も、周期で割った余りの時刻から流し直す）。

import { loadFontFor, type Stage, type StageQuery } from '@yoribi/stage';
import { CAST } from './cast.ts';
import { buildCast } from './scenes/cast.ts';
import { buildDay, PLACE, type DayImages, type PlaceState } from './scenes/day.ts';
import { buildNight, NIGHT_PERIOD } from './scenes/night.ts';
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

/** 台本の周期（ms） */
export const PERIODS = {
  flick: 6000,
  place: PLACE.end + 300 + 1000,
  night: NIGHT_PERIOD,
} as const;

type Ev = { t: number; type: 'down' | 'move' | 'up'; y: number };

function drag(t0: number, y0: number, dy: number, ms: number): Ev[] {
  const ev: Ev[] = [{ t: t0, type: 'down', y: y0 }];
  const n = Math.max(2, Math.round(ms / 16));
  for (let k = 1; k <= n; k++) {
    const u = k / n;
    ev.push({ t: t0 + ms * u, type: 'move', y: y0 + dy * (1 - (1 - u) * (1 - u)) });
  }
  ev.push({ t: t0 + ms, type: 'up', y: y0 + dy });
  return ev;
}

/** めくりの台本：場面 1 → 2（上へ弾く）、止まって見せ、2 → 1 へ戻す */
const FLICK: Ev[] = [...drag(900, 1500, -480, 140), ...drag(3900, 900, 480, 140)];

function loadImg(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** 場面の層の時刻を、周期で割った余りにそろえる（台本を繰り返すため） */
function loopPlanes(stage: Stage, period: number, t: number): number {
  const local = ((t % period) + period) % period;
  for (const p of stage.scene.planes) p.timeOffset = local - t;
  return local;
}

export function mountStyleB(
  stage: Stage,
  q: StageQuery,
  canvas: HTMLCanvasElement,
  assets: StyleBAssets,
): StyleBMount {
  const demo = q.params.get('demo');
  const scene = q.params.get('scene') ?? (demo === 'night' ? 'night' : 'day1');
  const fonts = Promise.all(
    allText(CAST.map((c) => c.name)).flatMap((s) =>
      Object.values(styles).map((st) => loadFontFor(st, s)),
    ),
  );
  let dispose = () => {};
  let before: Promise<unknown> = fonts;

  if (scene === 'cast') {
    buildCast(stage);
  } else if (scene === 'night' || scene === 'night-wide' || demo === 'night') {
    const night = buildNight(stage, { wide: scene === 'night-wide' });
    if (demo === 'night') {
      stage.onFrame = (t) => night.frame(loopPlanes(stage, PERIODS.night, t));
    } else {
      stage.onFrame = (t) => night.frame(t);
    }
  } else {
    const images: DayImages = { amara: null, luca: null, futa: null };
    before = Promise.all([
      fonts,
      loadImg(assets.photos.amara).then((i) => (images.amara = i)),
      loadImg(assets.photos.luca).then((i) => (images.luca = i)),
      loadImg(assets.photos.futa).then((i) => (images.futa = i)),
    ]);
    const place: PlaceState = { placedAt: null };
    if (scene === 'day1-after') place.placedAt = -1e6;
    if (demo === 'place') place.placedAt = 300;
    const day = buildDay(stage, images, place, scene === 'day2' ? 1 : 0);
    const { pager } = day;
    const progress = q.params.get('progress');
    if (demo === 'flick') {
      stage.onFrame = (t) => {
        const lt = loopPlanes(stage, PERIODS.flick, t);
        pager.setProgress(0);
        for (const e of FLICK) {
          if (e.t > lt) break;
          if (e.type === 'down') pager.pointerDown(e.y, e.t);
          else if (e.type === 'move') pager.pointerMove(e.y, e.t);
          else pager.pointerUp(e.t);
        }
        pager.update(lt);
      };
    } else if (demo === 'place') {
      stage.onFrame = (t) => pager.update(loopPlanes(stage, PERIODS.place, t));
    } else {
      if (progress !== null && progress !== '') pager.setProgress(Number(progress));
      stage.onFrame = (t) => pager.update(t);
      if (!demo) {
        pager.onTap = (x, y, t) => {
          if (day.hitEmpty(x, y)) place.placedAt = t;
        };
        dispose = pager.attach(canvas);
      }
    }
  }
  void canvas;
  return {
    before,
    dispose: () => dispose(),
    report: () => ({ scene, demo }),
  };
}
