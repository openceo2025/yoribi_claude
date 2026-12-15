// 見本の一覧（キット v1 の確認用）：姿の一覧、ポーズ表、小物、場所。
// どれも生成りの台紙の上に並べ、名前の札を付ける。製品の画面ではない。

import { Group, hash, Plane, Shape, type Rig, type Stage } from '@yoribi/stage';
import type { DayPhotos } from './day.ts';
import { createFigure } from './figure.ts';
import { CAST, islandCast } from './looks.ts';
import { createPlace, PLACE_NAMES, SPOTS, type PlaceKind } from './places.ts';
import { POSE_SHEET, POSES, MORE } from './poses.ts';
import {
  band,
  campfire,
  cloth,
  coconut,
  coconutCup,
  driftwood,
  emptySlot,
  firewood,
  fruit,
  leafMat,
  nameTag,
  notePaper,
  palm,
  pin,
  rock,
  shell,
  tag,
} from './props.ts';
import { tornPhoto } from './photo.ts';
import { fromPoints, type Pt } from './shapes.ts';
import { washi } from './washi.ts';

/** 台紙（上下のはみ出しまで）と、見出しの帯 */
function sheetBack(stage: Stage, seed: number, title: string, sub: string): Plane {
  const back = stage.scene.add(new Plane('sheet-back', { depth: 0 }));
  back.cache = true;
  back.add(
    new Shape(
      fromPoints([
        [-140, -420],
        [1220, -420],
        [1220, 2360],
        [-140, 2360],
      ] as Pt[]),
      washi({ fill: '#efe2c6', rough: 14, rim: 10, seed: seed + 1 }),
      'sheet',
    ),
  );
  const head = stage.scene.add(new Plane('sheet-head', { depth: 0.8 }));
  head.cache = true;
  head.add(band(title, sub, seed + 2, 540, 110, -0.01));
  return back;
}

function label(text: string, seed: number, self = false): Group {
  const g = nameTag(text, seed);
  if (self) g.name = `self-${text}`;
  return g;
}

// ---------------------------------------------------------------------------

/** 姿の一覧：seed から決まる 20 人（島ごとの六人の作り方で、4 つの島ぶん）と、G1 の六人 */
export function buildAvatarSheet(stage: Stage, seed: number): string[] {
  const texts: string[] = ['姿の一覧', '姿は、流れ着いたとき一度だけ決まる'];
  sheetBack(stage, seed, texts[0] as string, texts[1] as string);
  const figs = stage.scene.add(new Plane('sheet-figs', { depth: 0.5 }));
  const labels = stage.scene.add(new Plane('sheet-labels', { depth: 0.7 }));
  labels.cache = true;
  const looks = [0, 1, 2, 3].flatMap((island) =>
    islandCast(hash(seed, 'island', island), ['1', '2', '3', '4', '5'], -1),
  );
  looks.forEach((look, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const x = 120 + col * 210;
    const y = 640 + row * 400;
    const rig: Rig = createFigure({ look, seed: hash(seed, 'avatar', i), name: `avatar${i}` });
    rig.set({ x, y, scaleX: 0.82, scaleY: 0.82 });
    rig.timeOffset = i * 233;
    rig.play(POSES.standAs(i), { at: 0 });
    figs.add(rig);
    // 島ごとに台紙の色を変えた小さな札（どの島の組か）
    const t = `${String.fromCharCode(0x41 + row)}${col + 1}`;
    texts.push(t);
    labels
      .add(label(t, hash(seed, 'lbl', i)))
      .set({ x, y: y + 60, rotation: (i % 2 ? 1 : -1) * 0.03 });
  });
  return texts;
}

/** ポーズ表：24 のポーズを、六人に順に割り当てて並べる */
export function buildPoseSheet(stage: Stage, seed: number): string[] {
  const texts: string[] = ['ポーズ表', '六人の誰にも同じポーズが使える'];
  sheetBack(stage, seed, texts[0] as string, texts[1] as string);
  const figs = stage.scene.add(new Plane('sheet-figs', { depth: 0.5 }));
  const labels = stage.scene.add(new Plane('sheet-labels', { depth: 0.7 }));
  labels.cache = true;
  POSE_SHEET.forEach((p, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 150 + col * 260;
    const y = 590 + row * 290;
    const look = CAST[i % CAST.length] ?? (CAST[0] as (typeof CAST)[number]);
    const rig: Rig = createFigure({ look, seed: hash(seed, look.name), name: `pose-${p.key}` });
    rig.set({ x, y, scaleX: 0.7, scaleY: 0.7 });
    rig.timeOffset = i * 271;
    rig.play(p.pose, { at: 0 });
    figs.add(rig);
    texts.push(p.label);
    labels
      .add(label(p.label, hash(seed, 'pl', i)))
      .set({ x, y: y + 52, rotation: (i % 2 ? 1 : -1) * 0.025 });
  });
  return texts;
}

/** 小物の一覧 */
export function buildPropSheet(stage: Stage, seed: number, photos: DayPhotos): string[] {
  const texts: string[] = ['小物', 'すべて、ちぎった和紙で作る'];
  sheetBack(stage, seed, texts[0] as string, texts[1] as string);
  const items = stage.scene.add(new Plane('sheet-items', { depth: 0.5 }));
  const moving = stage.scene.add(new Plane('sheet-moving', { depth: 0.55 }));
  const labels = stage.scene.add(new Plane('sheet-labels', { depth: 0.7 }));
  items.cache = true;
  labels.cache = true;
  const put = (g: Group, name: string, x: number, y: number, ly: number, plane = items, k = 1) => {
    plane.add(g).set({ x, y, scaleX: k, scaleY: k });
    texts.push(name);
    labels.add(label(name, hash(seed, name))).set({ x, y: ly });
  };
  // 1 段目：写真と枠と文字の紙
  const ph = tornPhoto(photos.amara, 200, 236, seed + 1, 'photo');
  const g1 = new Group('photo-g');
  g1.add(ph);
  put(g1, '写真', 170, 470, 640);
  const es = emptySlot(seed + 2, 200, 236);
  put(es, '空の枠', 420, 470, 640);
  const tg = tag('要求の札', seed + 3);
  put(tg, '札', 720, 430, 640);
  const np = notePaper('ひとことの紙', seed + 4, 300);
  put(np, 'ひとこと', 720, 540, 640);
  const pg = new Group('pins');
  pg.add(pin(seed + 5)).set({ x: -20 });
  pg.add(pin(seed + 6)).set({ x: 20, rotation: 0.3 });
  put(pg, '留め具', 960, 470, 640, items, 1.8);
  // 2 段目：浜のもの
  put(coconut(seed + 10), '椰子の実', 150, 800, 900, items, 1.6);
  put(coconutCup(seed + 11), '実の器', 370, 810, 900, items, 1.6);
  put(shell(seed + 12, 'clam'), '貝', 560, 800, 900, items, 1.8);
  const sp = shell(seed + 13, 'spiral');
  put(sp, '巻き貝', 720, 800, 900, items, 1.8);
  put(fruit(seed + 14), '木の実', 900, 800, 900, items, 1.8);
  // 3 段目：大きなもの
  put(driftwood(seed + 20, 330, 34), '流木', 120, 1080, 1180);
  put(rock(seed + 21, 90), '岩', 640, 1080, 1180);
  put(firewood(seed + 22), '薪', 890, 1070, 1180);
  // 4 段目：寝床・布・焚火（火は動く層へ）
  put(leafMat(seed + 30, 330), '葉の寝床', 210, 1400, 1520);
  const cl = new Group('cloth-line');
  cl.add(cloth(seed + 31, '#4f9aa8', 120, 150)).set({ x: -70 });
  cl.add(cloth(seed + 32, '#e9a83a', 100, 130)).set({ x: 70, y: 6 });
  put(cl, '干した布', 560, 1320, 1520);
  const fire = campfire(seed + 33).group;
  put(fire, '焚火', 880, 1440, 1520, moving);
  // 5 段目：椰子（葉はコマごとに揺れる）
  const p = palm(
    seed + 40,
    [
      [0, 0],
      [10, -180],
      [40, -320],
    ],
    [42, -330],
    [
      [-150, 200, 0.3],
      [-40, 220, 0.5],
      [30, 190, 0.6],
      [140, 210, -0.4],
    ],
  );
  const pg2 = new Group('palm');
  pg2.add(p.trunk);
  pg2.add(p.crown);
  pg2.set({ scaleX: 0.9, scaleY: 0.9 });
  put(pg2, '椰子', 270, 2000, 2060, moving);
  const bd = band('語りの帯', '文字は紙に書いて、絵の中に置く', seed + 50, 0, 0, 0.02);
  bd.set({ scaleX: 0.62, scaleY: 0.62 });
  items.add(bd).set({ x: 720, y: 1820 });
  texts.push('語りの帯', '文字は紙に書いて、絵の中に置く', '要求の札', 'ひとことの紙');
  return texts;
}

/** 場所の見本：場所 1 つと、そこに立つ六人 */
export function buildPlaceSheet(stage: Stage, seed: number, kind: PlaceKind): string[] {
  const name = PLACE_NAMES[kind];
  const texts = [name, '場所'];
  const pager = createPlace(stage, kind, seed, () => {
    const chars = new Plane('p0:chars', { depth: 0.6 });
    const spots = SPOTS[kind];
    const poses = {
      beach: [POSES.standAs(0), MORE.lookUp, POSES.pickUp, POSES.sit, MORE.wave, POSES.standAs(4)],
      spring: [
        POSES.lookAtHand,
        MORE.pointSide,
        MORE.hold,
        POSES.sit,
        POSES.cheer,
        POSES.standAs(2),
      ],
      grove: [MORE.doze, POSES.standAs(1), MORE.hugKnees, POSES.sit, MORE.lookUp, MORE.wave],
    }[kind];
    CAST.forEach((look, i) => {
      const sp = spots[i] ?? { x: 540, y: 1800, s: 1.4 };
      const rig = createFigure({ look, seed: hash(seed, look.name), name: look.name });
      rig.set({ x: sp.x, y: sp.y, scaleX: sp.s, scaleY: sp.s });
      rig.timeOffset = i * 431;
      rig.play(poses[i] ?? POSES.stand, { at: 0 });
      chars.add(rig);
    });
    // 奥の人から描く（y の小さい順）
    chars.children.sort((a, b) => a.y - b.y);
    const head = new Plane('p0:band', { depth: 0.8 });
    head.cache = true;
    head.add(band('場所', name, seed + 9, 330, 200, -0.02));
    return [chars, head];
  });
  stage.onFrame = (t) => pager.update(t);
  return texts;
}
