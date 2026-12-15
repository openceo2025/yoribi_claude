// 見本画面（/lab/kit）の中身。指定の読み取りは見本画面の側（labkit の labQuery）で行い、ここには結果を渡す。
//
//   scene=cast|avatars|poses|props|places|day1|day1-after|day2|night|night-wide
//   scene=place-beach|place-spring|place-grove|place-night   場所 4 つを 1 枚ずつ
//   scene=day1&progress=0.5      めくりの途中
//   demo=flick|place|night       台本つきの再生（終わると 1 秒ほど止まって、繰り返す）
//   指定なし                       場面 1。上へフリックで場面 2。空の枠を押すと写真を置く演出
//
// 調べるための指定（製品では使わない）：
//   figcache=0     キャラをコマごとに焼かない（焼いた絵と比べる、重さを比べる）
//   hide=a,b       名前がその文字で始まる層を描かない（重さの内訳を調べる）

import { loadFontFor, type Node, type Stage, type StageQuery } from '@yoribi/stage';
import { CAST } from './looks.ts';
import { buildCastSheet } from './cast-sheet.ts';
import { createDay, hitsEmptySlot, PLACE, type DayPhotos } from './day.ts';
import { createNight } from './night.ts';
import { allTexts, STYLE } from './text.ts';
import { setFigureCache } from './figure.ts';
import { buildAvatarSheet, buildPlaceSheet, buildPoseSheet, buildPropSheet } from './sheets.ts';
import { PLACES, type PlaceKind } from './places.ts';

export type StylePhotos = DayPhotos;

export interface KitLab {
  /** 描く前に待つもの（フォント） */
  ready: Promise<unknown>;
  /** 片付け（入力を外す） */
  dispose: () => void;
}

export function fontsReady(extra: readonly string[] = []): Promise<unknown> {
  const texts = [...allTexts(CAST.map((c) => c.name)), ...extra];
  const styles = Object.values(STYLE);
  return Promise.all(styles.flatMap((s) => texts.map((t) => loadFontFor(s, t))));
}

/** 台本の指の動き（設計空間の y、時刻 ms） */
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

/** めくり：上へ弾いて場面 2 へ、止まって、下へ弾いて戻る。6 秒で 1 周（最後の 1 秒は止まる） */
export const FLICK_PERIOD = 6000;
const FLICK: Ev[] = [...drag(700, 1500, -480, 140), ...drag(3300, 800, 480, 140)];
/** 写真を置く：約 3.6 秒の演出のあと、1.4 秒止まって繰り返す */
export const PLACE_PERIOD = 5000;

/** 名前がどれかで始まる Node を描かない（重さの内訳を調べるため） */
function hider(stage: Stage, prefixes: readonly string[]): () => void {
  const walk = (n: Node) => {
    if (prefixes.some((p) => n.name.startsWith(p))) n.visible = false;
    for (const c of n.children) walk(c);
  };
  return () => stage.scene.planes.forEach(walk);
}

export function mountKit(
  stage: Stage,
  q: StageQuery,
  photos: StylePhotos,
  canvas: HTMLCanvasElement,
): KitLab {
  const seed = q.seed ?? 1;
  const scene = q.params.get('scene') ?? '';
  const demo = q.params.get('demo') ?? '';
  const disposers: (() => void)[] = [];
  setFigureCache(q.params.get('figcache') !== '0');
  const extraTexts: string[] = [];

  if (scene === 'cast') {
    buildCastSheet(stage, seed);
  } else if (scene === 'avatars') {
    extraTexts.push(...buildAvatarSheet(stage, seed));
  } else if (scene === 'poses') {
    extraTexts.push(...buildPoseSheet(stage, seed));
  } else if (scene === 'props') {
    extraTexts.push(...buildPropSheet(stage, seed, photos));
  } else if (scene.startsWith('place-') && scene !== 'place-night') {
    const kind = scene.slice('place-'.length) as PlaceKind;
    if (!PLACES.includes(kind)) throw new Error(`場所がない: ${kind}`);
    extraTexts.push(...buildPlaceSheet(stage, seed, kind));
  } else if (
    scene === 'night' ||
    scene === 'night-wide' ||
    scene === 'place-night' ||
    demo === 'night'
  ) {
    createNight(stage, {
      seed,
      wide: scene === 'night-wide',
      loop: demo === 'night',
      empty: scene === 'place-night',
    });
  } else {
    let tapAt: number | null = null;
    const placeElapsed = (t: number): number | null => {
      if (scene === 'day1-after') return 100000;
      if (demo === 'place') return ((t % PLACE_PERIOD) + PLACE_PERIOD) % PLACE_PERIOD;
      return tapAt === null ? null : Math.max(0, t - tapAt);
    };
    const pager = createDay(stage, { seed, photos, placeElapsed });
    const progress = q.params.get('progress');
    if (demo === 'flick') {
      stage.onFrame = (t) => {
        const local = t % FLICK_PERIOD;
        pager.setProgress(0);
        for (const e of FLICK) {
          if (e.t > local) break;
          if (e.type === 'down') pager.pointerDown(e.y, e.t);
          else if (e.type === 'move') pager.pointerMove(e.y, e.t);
          else pager.pointerUp(e.t);
        }
        pager.update(local);
      };
    } else {
      if (scene === 'day2') pager.setProgress(1);
      else if (progress !== null && progress !== '') pager.setProgress(Number(progress));
      stage.onFrame = (t) => pager.update(t);
      if (!demo && !scene) {
        disposers.push(pager.attach(canvas));
        pager.onTap = (x, y, t) => {
          if (tapAt !== null) return;
          if (Math.abs(pager.progress) > 0.01) return;
          if (hitsEmptySlot(x, y)) tapAt = t - PLACE.cutStart + 100;
        };
      }
    }
  }

  const hide = (q.params.get('hide') ?? '').split(',').filter(Boolean);
  if (hide.length) {
    const apply = hider(stage, hide);
    const prev = stage.onFrame;
    stage.onFrame = (t) => {
      prev?.(t);
      apply();
    };
    apply();
  }
  return {
    ready: fontsReady(extraTexts),
    dispose: () => disposers.forEach((d) => d()),
  };
}
