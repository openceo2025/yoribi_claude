// 昼：浜の紙芝居。場面 1（B07 すぐ食べられるもの、朝）と場面 2（B08 温かいもの、昼）。
//
// 残る層（めくっても動かない）：空・朝焼けの帯・太陽・遠い島・海。
// ページの層：中景（砂・椰子の幹・岩）、葉（揺れる）、波（揺れる）、写真の綱、飛ぶ写真、キャラ、語りの帯、最前景。

import {
  Group,
  hash,
  Pager,
  Plane,
  Shape,
  TextBlock,
  type Interpolatable,
  type PageDef,
  type PaperPath,
  type PhotoItem,
  type Rig,
  type Stage,
} from '@yoribi/stage';
import { CAST } from './cast.ts';
import { createFigure, POSES } from './figure.ts';
import { DAY, WASHI } from './palette.ts';
import { tornPhoto } from './photo.ts';
import {
  blobUnion,
  fromPoints,
  frond,
  lumpy,
  oval,
  ribbon,
  smoothClosed,
  type Pt,
} from './shapes.ts';
import { beatText, STYLE } from './text.ts';
import { washi, type WashiOptions } from './washi.ts';

export interface DayPhotos {
  amara: CanvasImageSource;
  luka: CanvasImageSource;
  futa: CanvasImageSource;
}

/** 写真を置く演出の時刻表（ms、演出の始まりから） */
export const PLACE = {
  cutStart: 300,
  cutEnd: 1100,
  flyEnd: 2100,
  raise: 2150,
  react: 2400,
  done: 3600,
} as const;

export interface DayContext {
  seed: number;
  photos: DayPhotos;
  /** 時刻 t（ステージの時刻）での、写真を置く演出の経過（ms）。null なら置いていない */
  placeElapsed: (t: number) => number | null;
}

const SLOT = {
  // 3 つの枠は同じ大きさ・同じ作り（ちぎった紙片）。1 枚ずつ離して、少し傾ける
  empty: { x: 348, y: 1050, w: 266, h: 310, rot: -0.06 },
  amara: { x: 643, y: 1030, w: 266, h: 310, rot: 0.05 },
  luka: { x: 935, y: 1055, w: 266, h: 310, rot: -0.035 },
};

const shape = (path: PaperPath, o: WashiOptions, name: string) => new Shape(path, washi(o), name);

function rect(x0: number, y0: number, x1: number, y1: number): PaperPath {
  return fromPoints([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);
}

// ---------------------------------------------------------------------------
// 残る層

interface SunValues {
  x: number;
  y: number;
  r: number;
  warm: number;
}

const PERSIST: Record<string, Interpolatable>[] = [
  { sun: { x: 850, y: 640, r: 1, warm: 1 }, dawn: { a: 1 }, still: { k: 0 } },
  { sun: { x: 900, y: 470, r: 0.82, warm: 0 }, dawn: { a: 0.15 }, still: { k: 0 } },
];

function persistent(pager: Pager, seed: number) {
  const sky = new Plane('sky', { depth: 0, persist: 'still' });
  sky.cache = true;
  sky.add(
    shape(
      rect(-160, -360, 1240, 900),
      { fill: DAY.skyTop, rough: 14, rim: 8, seed: seed + 1 },
      'sky',
    ),
  );
  sky
    .add(
      shape(
        smoothClosed([
          [-200, 360],
          [300, 300],
          [700, 330],
          [1280, 280],
          [1280, 900],
          [-200, 900],
        ]),
        { fill: DAY.skyMid, rough: 14, rim: 9, seed: seed + 2 },
        'sky-low',
      ),
    )
    .set({ y: 40 });
  // 雲：生成りのちぎった紙
  const clouds: [number, number, number, number][] = [
    [140, 120, 150, 46],
    [980, 420, 120, 34],
    [420, 520, 110, 30],
  ];
  clouds.forEach(([x, y, rx, ry], i) =>
    sky
      .add(
        shape(
          blobUnion([
            { cx: 0, cy: 0, rx, ry },
            { cx: -rx * 0.45, cy: -ry * 0.5, rx: rx * 0.5, ry: ry * 0.9 },
            { cx: rx * 0.35, cy: -ry * 0.7, rx: rx * 0.45, ry: ry },
          ]),
          { fill: '#f7f0e0', rough: 9, rim: 6, seed: seed + 10 + i },
          `cloud${i}`,
        ),
      )
      .set({ x, y }),
  );
  pager.addPersistent(sky, () => {});

  // 朝焼けの帯：不透明度だけ変える（焼いた絵はそのまま）
  const dawn = new Plane('dawn', { depth: 0.02, persist: 'dawn' });
  dawn.cache = true;
  dawn
    .add(
      shape(
        smoothClosed([
          [-200, 640],
          [260, 600],
          [640, 630],
          [1280, 580],
          [1280, 820],
          [-200, 820],
        ]),
        { fill: DAY.skyLow, rough: 13, rim: 9, seed: seed + 3 },
        'dawn',
      ),
    )
    .set({ y: 0 });
  pager.addPersistent(dawn, (p, v) => {
    p.opacity = (v as { a: number }).a;
  });

  // 太陽：朝の柿色と昼の山吹色の 2 枚を重ね、不透明度で移る
  const sunPlane = new Plane('sun', { depth: 0.05, persist: 'sun' });
  const sun = sunPlane.add(new Group('sun'));
  const morning = sun.add(
    shape(
      oval(118, 118, 0, 0, 64),
      { fill: DAY.sunMorning, rough: 9, rim: 7, seed: seed + 4 },
      'sun-m',
    ),
  );
  const noon = sun.add(
    shape(
      oval(118, 118, 0, 0, 64),
      { fill: DAY.sunNoon, rough: 9, rim: 7, seed: seed + 5 },
      'sun-n',
    ),
  );
  pager.addPersistent(sunPlane, (_p, v) => {
    const s = v as unknown as SunValues;
    sun.set({ x: s.x, y: s.y, scaleX: s.r, scaleY: s.r });
    morning.opacity = 1;
    noon.opacity = 1 - s.warm;
  });

  // 遠い島
  const far = new Plane('far', { depth: 0.1, persist: 'still' });
  far.cache = true;
  far
    .add(
      shape(
        lumpy(300, 90, seed + 6, 0.08),
        { fill: DAY.far, rough: 10, rim: 7, seed: seed + 6 },
        'isle1',
      ),
    )
    .set({ x: 300, y: 770 });
  far
    .add(
      shape(
        lumpy(170, 60, seed + 7, 0.1),
        { fill: DAY.farNear, rough: 9, rim: 6, seed: seed + 7 },
        'isle2',
      ),
    )
    .set({ x: 590, y: 780 });
  pager.addPersistent(far, () => {});

  // 海（水平線から下のはみ出しまで）
  const sea = new Plane('sea', { depth: 0.15, persist: 'still' });
  sea.cache = true;
  sea.add(
    shape(rect(-160, 760, 1240, 2420), { fill: DAY.sea, rough: 12, rim: 7, seed: seed + 8 }, 'sea'),
  );
  const stripes: [number, number, number][] = [
    [820, 520, 0.02],
    [960, 640, -0.015],
    [1120, 700, 0.01],
  ];
  stripes.forEach(([y, w, rot], i) =>
    sea
      .add(
        shape(
          lumpy(w, 16 + i * 4, seed + 20 + i, 0.05),
          { fill: DAY.seaLight, rough: 8, rim: 4, seed: seed + 20 + i },
          `ripple${i}`,
        ),
      )
      .set({ x: 300 + i * 260, y, rotation: rot }),
  );
  pager.addPersistent(sea, () => {});
}

// ---------------------------------------------------------------------------
// ページの部品

/** 語りの帯：ちぎった鳥の子の紙。見出しは小さく、語りは大きく */
function band(id: 'B07' | 'B08', seed: number, x: number, y: number, rot: number): Group {
  const tx = beatText(id);
  const g = new Group(`band-${id}`);
  const head = g.add(new TextBlock(tx.heading, STYLE.title, { name: 'heading' }));
  const text = g.add(new TextBlock(tx.narration, STYLE.narration, { name: 'narration' }));
  const hm = head.measure();
  const tm = text.measure();
  const w = Math.max(hm.boxWidth, tm.boxWidth) + 110;
  const h = hm.height + 16 + tm.height + 90;
  const paper = g.add(
    shape(roundish(w, h, seed), { fill: WASHI.torinoko, rough: 11, rim: 8, seed }, 'band-paper'),
  );
  paper.z = -1;
  head.set({ x: -w / 2 + 55, y: -h / 2 + 45 });
  text.set({ x: -w / 2 + 55, y: -h / 2 + 45 + hm.height + 16 });
  g.set({ x, y, rotation: rot });
  return g;
}

/** 角の丸い、少しゆがんだ紙の形 */
function roundish(w: number, h: number, seed: number): PaperPath {
  const r = hash(seed, 'roundish') % 1000;
  const k = (r / 1000) * 10;
  return smoothClosed(
    [
      [-w / 2 + 10, -h / 2 + k],
      [0, -h / 2 - 6],
      [w / 2 - 6, -h / 2 + 4],
      [w / 2 + 4, 0],
      [w / 2 - 10, h / 2 - k],
      [0, h / 2 + 4],
      [-w / 2 + 4, h / 2 - 2],
      [-w / 2 - 6, 0],
    ],
    10,
  );
}

/** 札（要求）：小さな生成りの紙に文字 */
function tag(text: string, seed: number): Group {
  const g = new Group('request-tag');
  const t = g.add(new TextBlock(text, STYLE.request, { anchorX: 0.5, anchorY: 0.5 }));
  const m = t.measure();
  const w = m.boxWidth + 70;
  const h = m.height + 56;
  g.add(
    shape(roundish(w, h, seed), { fill: WASHI.kinari, rough: 7, rim: 5, seed }, 'tag-paper'),
  ).z = -1;
  return g;
}

/** 名前の小さな札 */
function nameTag(name: string, seed: number): Group {
  const g = new Group(`name-${name}`);
  const t = g.add(new TextBlock(name, STYLE.name, { anchorX: 0.5, anchorY: 0.5 }));
  const m = t.measure();
  g.add(
    shape(
      lumpy(m.boxWidth / 2 + 26, 30, seed, 0.04),
      { fill: WASHI.kinari, rough: 5, rim: 3.5, seed },
      'name-paper',
    ),
  ).z = -1;
  return g;
}

/** 洗濯ばさみの代わりの、小さな木の留め具 */
function pin(seed: number): Shape {
  return shape(
    lumpy(11, 22, seed, 0.06),
    { fill: DAY.driftwood, rough: 3, rim: 2, seed, mottle: 0.5, fibers: 0.3 },
    'pin',
  );
}

/** 椰子の木（幹と葉）。幹は焼く層へ、葉は揺れる層へ */
function palm(
  seed: number,
  trunkPts: Pt[],
  crown: Pt,
  leaves: [number, number, number][],
): { trunk: Group; crown: Group } {
  const trunk = new Group('palm-trunk');
  trunk.add(
    shape(
      ribbon(trunkPts, (u) => 70 - 30 * u),
      { fill: DAY.trunk, rough: 7, rim: 5, seed: seed + 1 },
      'trunk',
    ),
  );
  // 幹の節（ちぎった帯を重ねる）
  for (let i = 1; i < 7; i++) {
    const u = i / 7;
    const n = trunkPts.length - 1;
    const f = u * n;
    const a = trunkPts[Math.floor(f)] as Pt;
    const b = trunkPts[Math.min(n, Math.floor(f) + 1)] as Pt;
    const x = a[0] + (b[0] - a[0]) * (f - Math.floor(f));
    const y = a[1] + (b[1] - a[1]) * (f - Math.floor(f));
    trunk
      .add(
        shape(
          lumpy(34 - u * 12, 7, seed + 40 + i, 0.1),
          { fill: DAY.trunkDark, rough: 3.5, rim: 2.5, seed: seed + 40 + i },
          `ring${i}`,
        ),
      )
      .set({ x, y, rotation: -0.15 });
  }
  const crownG = new Group('palm-crown');
  crownG.set({ x: crown[0], y: crown[1] });
  leaves.forEach(([a, L, droop], i) => {
    const leaf = crownG.add(
      shape(
        frond(L, 46, (a * Math.PI) / 180, droop, seed + 60 + i, 7),
        { fill: i % 2 ? DAY.frond : DAY.frondDark, rough: 6, rim: 4, seed: seed + 60 + i },
        `frond${i}`,
      ),
    );
    leaf.frameRate = 8;
    const ph = (hash(seed, i) % 1000) / 1000;
    leaf.animate((n, t) => {
      n.rotation = 0.035 * Math.sin((t / 2600 + ph) * Math.PI * 2);
    });
  });
  // 椰子の実
  (
    [
      [-18, 16],
      [16, 22],
      [0, 38],
    ] as Pt[]
  ).forEach(([x, y], i) =>
    crownG
      .add(
        shape(
          oval(19, 21, 0, 0, 24),
          { fill: DAY.coconut, rough: 4, rim: 3, seed: seed + 80 + i },
          `nut${i}`,
        ),
      )
      .set({ x, y }),
  );
  return { trunk, crown: crownG };
}

/** 打ち寄せる波：白い紙の帯が、3 コマ打ちで寄せては返す */
function waves(seed: number, line: [number, number, number?][]): Group {
  const g = new Group('waves');
  line.forEach(([x, y, rot], i) => {
    const w = shape(
      lumpy(150 + (i % 2) * 40, 14, seed + 100 + i, 0.05),
      { fill: DAY.foam, rough: 6, rim: 4, seed: seed + 100 + i, mottle: 0.3 },
      `wave${i}`,
    );
    w.frameRate = 8;
    const ph = i * 0.37;
    w.animate((n, t) => {
      const u = Math.sin((t / 2400 + ph) * Math.PI * 2);
      n.x = x + u * 10;
      n.y = y + u * 9;
      n.opacity = 0.7 + 0.3 * u;
    });
    w.rotation = rot ?? 0.04;
    g.add(w);
  });
  return g;
}

/** 空の枠：何も載っていない生成りの紙。ここに写真を置ける */
function emptySlot(seed: number, w: number, h: number): Group {
  const g = new Group('empty-slot');
  // 写真と同じ形の、空の台紙（ちぎった生成りの紙）
  const sheet = smoothClosed(
    [
      [-w / 2, -h / 2],
      [w / 2, -h / 2 + 3],
      [w / 2 + 2, h / 2],
      [-w / 2 + 2, h / 2 - 2],
    ],
    8,
  );
  g.add(shape(sheet, { fill: '#f7efde', rough: 9, rim: 9, seed, mottle: 0.5 }, 'blank'));
  // 写真が入る所：一段くすんだ紙を、写真の窓と同じ大きさで
  g.add(
    shape(
      smoothClosed(
        [
          [-w / 2 + 22, -h / 2 + 22],
          [w / 2 - 22, -h / 2 + 24],
          [w / 2 - 20, h / 2 - 22],
          [-w / 2 + 20, h / 2 - 24],
        ],
        8,
      ),
      { fill: '#e6d8bd', rough: 6, rim: 3, seed: seed + 1, mottle: 0.7, fiber: '#f3e9d4' },
      'hollow',
    ),
  );
  const t = g.add(new TextBlock('ここに置ける', STYLE.small, { anchorX: 0.5, anchorY: 0.5 }));
  t.set({ y: h / 2 - 54 });
  return g;
}

// ---------------------------------------------------------------------------
// 場面 1

// 浜の線：左奥から右手前へ、大きく斜めにうねる
const SHORE1: Pt[] = [
  [-160, 1100],
  [200, 1180],
  [520, 1330],
  [820, 1420],
  [1240, 1580],
];

function sandBelow(line: Pt[], bottom: number): PaperPath {
  return smoothClosed([...line, [1260, bottom], [-180, bottom]], 6);
}

/** 上の線と、ゆるく波打つ下の線のあいだの紙（地面を何枚かに分けて、めくりでばらけるように） */
function sandBetween(line: Pt[], bottom: number, wobble = 40): PaperPath {
  return smoothClosed(
    [
      ...line,
      [1260, bottom + wobble * 0.3],
      [900, bottom - wobble * 0.6],
      [500, bottom + wobble * 0.5],
      [100, bottom - wobble * 0.4],
      [-180, bottom + wobble * 0.2],
    ],
    6,
  );
}

/** 足もとの砂（キャラと同じくらいの速さで動く、別の紙） */
function groundPlane(name: string, seed: number, topY: number, color: string): Plane {
  const g = new Plane(name, { depth: 0.55 });
  g.cache = true;
  g.add(
    shape(
      sandBetween(
        [
          [-180, topY + 20],
          [260, topY - 30],
          [640, topY + 10],
          [1000, topY - 20],
          [1260, topY + 10],
        ],
        2200,
      ),
      { fill: color, rough: 13, rim: 10, seed },
      'ground',
    ),
  );
  return g;
}

function page1(ctx: DayContext): Plane[] {
  const seed = ctx.seed * 100 + 1;
  // 中景（焼く）
  const mid = new Plane('p0:mid', { depth: 0.35 });
  mid.cache = true;
  mid.add(
    shape(
      sandBetween(
        SHORE1.map(([x, y]) => [x, y - 30] as Pt),
        1760,
      ),
      { fill: DAY.wet, rough: 12, rim: 9, seed: seed + 1 },
      'wet',
    ),
  );
  mid.add(
    shape(
      sandBetween(
        SHORE1.map(([x, y]) => [x, y + 26] as Pt),
        1800,
      ),
      { fill: DAY.sand, rough: 13, rim: 10, seed: seed + 2 },
      'sand',
    ),
  );
  // 砂の明るいむら（大きな紙片を 2 枚）
  mid
    .add(
      shape(
        lumpy(330, 90, seed + 3, 0.1),
        { fill: DAY.sandLight, rough: 12, rim: 8, seed: seed + 3 },
        'sand-light1',
      ),
    )
    .set({ x: 260, y: 1560, rotation: 0.06 });
  mid
    .add(
      shape(
        lumpy(260, 70, seed + 4, 0.1),
        { fill: DAY.sandLight, rough: 12, rim: 8, seed: seed + 4 },
        'sand-light2',
      ),
    )
    .set({ x: 860, y: 1690, rotation: -0.05 });
  // 岩（右の水ぎわ）
  mid
    .add(
      shape(
        lumpy(92, 62, seed + 5, 0.14),
        { fill: DAY.rock, rough: 8, rim: 6, seed: seed + 5 },
        'rock1',
      ),
    )
    .set({ x: 420, y: 1330, rotation: 0.3 });
  mid
    .add(
      shape(
        lumpy(54, 38, seed + 6, 0.14),
        { fill: DAY.rockDark, rough: 6, rim: 5, seed: seed + 6 },
        'rock2',
      ),
    )
    .set({ x: 500, y: 1360 });
  // 流木（右手前寄り）
  mid
    .add(
      shape(
        ribbon(
          [
            [0, 0],
            [140, -14],
            [300, 4],
            [400, -10],
          ],
          (u) => 38 - 10 * u,
        ),
        { fill: DAY.driftwood, rough: 6, rim: 5, seed: seed + 7 },
        'driftwood',
      ),
    )
    .set({ x: 600, y: 1620, rotation: 0.05 });
  // 椰子
  const p = palm(
    seed + 10,
    [
      [140, 1700],
      [150, 1300],
      [190, 950],
      [240, 700],
      [262, 560],
    ],
    [262, 548],
    [
      [-160, 300, 0.25],
      [-120, 330, 0.35],
      [-60, 280, 0.6],
      [190, 300, -0.45],
      [150, 320, -0.2],
      [20, 260, 0.55],
      [-30, 240, 0.2],
    ],
  );
  mid.add(p.trunk);
  // 綱を張る棒（右）
  mid.add(
    shape(
      ribbon(
        [
          [1052, 1470],
          [1050, 1100],
          [1046, 820],
        ],
        () => 22,
      ),
      { fill: DAY.trunkDark, rough: 4, rim: 3, seed: seed + 20 },
      'stick',
    ),
  );

  // 葉（揺れる。焼かない）
  const leaves = new Plane('p0:leaves', { depth: 0.36 });
  leaves.add(p.crown);

  // 波（揺れる）
  const wv = new Plane('p0:waves', { depth: 0.34 });
  wv.add(
    waves(seed, [
      [300, 1205, 0.3],
      [690, 1360, 0.3],
      [1000, 1470, 0.36],
    ]),
  );

  // 写真の綱（焼く）
  const line = new Plane('p0:line', { depth: 0.48 });
  line.cache = true;
  line.add(
    shape(
      ribbon(
        [
          [238, 868],
          [500, 900],
          [780, 898],
          [1046, 836],
        ],
        () => 6,
        8,
      ),
      { fill: DAY.twine, rough: 2, rim: 1.2, seed: seed + 30, mottle: 0.2, fibers: 0 },
      'twine',
    ),
  );
  // 要求の札：椰子の幹に留めてある
  const req = line.add(tag(beatText('B07').request, seed + 31));
  req.set({ x: 345, y: 700, rotation: 0.035 });
  line.add(pin(seed + 32)).set({ x: 140, y: 662, rotation: 0.3 });
  // 置かれている写真（Amara、ルカ）と名前の札
  const amara = tornPhoto(ctx.photos.amara, SLOT.amara.w, SLOT.amara.h, seed + 40, 'photo-amara');
  amara.set({ x: SLOT.amara.x, y: SLOT.amara.y, rotation: SLOT.amara.rot });
  const luka = tornPhoto(ctx.photos.luka, SLOT.luka.w, SLOT.luka.h, seed + 41, 'photo-luka');
  luka.set({ x: SLOT.luka.x, y: SLOT.luka.y, rotation: SLOT.luka.rot });
  line.add(amara, luka);
  line
    .add(nameTag('Amara', seed + 42))
    .set({ x: SLOT.amara.x + 70, y: SLOT.amara.y + 178, rotation: -0.05 });
  line
    .add(nameTag('ルカ', seed + 43))
    .set({ x: SLOT.luka.x + 60, y: SLOT.luka.y + 178, rotation: 0.06 });
  // 空の枠
  const empty = line.add(emptySlot(seed + 44, SLOT.empty.w, SLOT.empty.h));
  empty.set({ x: SLOT.empty.x, y: SLOT.empty.y, rotation: SLOT.empty.rot });
  for (const s of [SLOT.empty, SLOT.amara, SLOT.luka]) {
    line.add(pin(hash(seed, s.x))).set({ x: s.x - 20, y: s.y - s.h / 2 - 4, rotation: 0.1 });
  }

  // 飛んでくる写真（ふうた）
  const fly = new Plane('p0:fly', { depth: 0.48 });
  const futa = tornPhoto(ctx.photos.futa, SLOT.empty.w, SLOT.empty.h, seed + 50, 'photo-futa');
  futa.visible = false;
  futa.animate((n, t) => {
    const e = ctx.placeElapsed(t);
    const ph = n as PhotoItem;
    if (e === null || e < PLACE.cutStart) {
      n.visible = false;
      return;
    }
    n.visible = true;
    // 切られる：ふうたの手もとで、四角い紙からちぎり出される
    const start = { x: 330, y: 1500, rot: 0.3, s: 0.55 };
    const end = { x: SLOT.empty.x, y: SLOT.empty.y, rot: SLOT.empty.rot, s: 1 };
    const c = clamp01((e - PLACE.cutStart) / (PLACE.cutEnd - PLACE.cutStart));
    ph.cut = c;
    const f = clamp01((e - PLACE.cutEnd) / (PLACE.flyEnd - PLACE.cutEnd));
    const u = 1 - (1 - f) * (1 - f) * (1 - f);
    n.x = start.x + (end.x - start.x) * u;
    n.y = start.y + (end.y - start.y) * u - 160 * Math.sin(Math.PI * f);
    n.rotation = start.rot + (end.rot - start.rot) * u + 0.25 * Math.sin(Math.PI * f);
    const s = start.s + (end.s - start.s) * u;
    n.scaleX = s;
    n.scaleY = s;
  });
  fly.add(futa);
  // 置いたあとの名前の札
  const fname = nameTag('ふうた', seed + 51);
  fname.set({ x: SLOT.empty.x - 50, y: SLOT.empty.y + 178, rotation: -0.06 });
  fname.animate((n, t) => {
    const e = ctx.placeElapsed(t);
    n.visible = e !== null && e >= PLACE.flyEnd;
  });
  fly.add(fname);

  // キャラ
  const chars = new Plane('p0:chars', { depth: 0.6 });
  const figs = cast(ctx.seed);
  const [amaraF, lukaF, futaF, mateoF, soyonF, noorF] = figs as [Rig, Rig, Rig, Rig, Rig, Rig];
  place(noorF, 735, 1395, 0.64, 0);
  place(mateoF, 905, 1445, 0.68, 1);
  place(amaraF, 520, 1790, 1.62, 2);
  place(soyonF, 960, 1880, 1.55, 3);
  place(futaF, 250, 1950, 1.8, 4);
  place(lukaF, 745, 2050, 1.82, 5);
  // 拾ったもの（貝）と手のひらの実
  mateoF
    .socket('handR')
    .add(
      shape(
        oval(16, 11, 0, 0, 20),
        { fill: '#f2c7b0', rough: 3, rim: 2, seed: seed + 60 },
        'shell',
      ),
    )
    .set({ y: 6 });
  soyonF
    .socket('handR')
    .add(
      shape(
        oval(15, 15, 0, 0, 20),
        { fill: '#d8442f', rough: 3, rim: 2, seed: seed + 61 },
        'fruit',
      ),
    )
    .set({ y: -4 });
  noorF.play(POSES.sitBack, { at: 0 });
  mateoF.play(POSES.pickUp, { at: 0 });
  amaraF.play(POSES.pointUpLeft, { at: 0 });
  soyonF.play(POSES.lookAtHand, { at: 0 });
  lukaF.play(POSES.hungry, { at: 0 });
  // ふうた：空の枠を見上げる。写真を置いたら掲げる。まわりは小さく反応する
  futaF.animate((n, t) => {
    const rig = n as Rig;
    const e = ctx.placeElapsed(t - n.timeOffset);
    const base = { ...POSES.lean(1, 0.7) };
    rig.play(base, { at: 0 });
    rig.setLayer('look', POSES.look(2, -7), { at: 0 });
    if (e !== null && e >= PLACE.raise)
      rig.play(POSES.raise, { at: t - e + PLACE.raise, blend: 260 });
  });
  const reactors: [Rig, number][] = [
    [amaraF, -8],
    [soyonF, -9],
    [lukaF, -7],
  ];
  for (const [r, lx] of reactors) {
    r.animate((n, t) => {
      const rig = n as Rig;
      const e = ctx.placeElapsed(t - n.timeOffset);
      const baseY = rig.data['baseY'] as number;
      if (e !== null && e >= PLACE.react) {
        rig.setLayer('react', POSES.look(lx, -6), { at: t - e + PLACE.react, blend: 300 });
        const k = clamp01((e - PLACE.react) / 500);
        n.y = baseY - Math.sin(Math.PI * k) * 16;
      } else {
        rig.setLayer('react', null, { at: 0 });
        n.y = baseY;
      }
    });
  }
  chars.add(noorF, mateoF, amaraF, soyonF, futaF, lukaF);

  // 語りの帯
  const bandPlane = new Plane('p0:band', { depth: 0.8 });
  bandPlane.cache = true;
  bandPlane.add(band('B07', seed + 70, 640, 230, -0.022));

  // 最前景
  const front = frontPlane('p0:front', seed + 80, [
    [-160, 2060],
    [300, 2040],
    [700, 2080],
    [1240, 2030],
  ]);
  const ground = groundPlane('p0:ground', seed + 90, 1700, DAY.sand);
  return [mid, wv, leaves, line, fly, ground, chars, bandPlane, front];
}

function frontPlane(name: string, seed: number, top: Pt[]): Plane {
  const front = new Plane(name, { depth: 0.95 });
  front.cache = true;
  front.add(
    shape(
      sandBelow(top, 2520),
      { fill: DAY.sandDark, rough: 12, rim: 9, seed: seed + 1 },
      'front-sand',
    ),
  );
  // 左下から入りこむ大きな葉
  front
    .add(
      shape(
        frond(640, 120, (-58 * Math.PI) / 180, 0.3, seed + 2, 7),
        { fill: DAY.leaf, rough: 7, rim: 5, seed: seed + 2 },
        'leaf1',
      ),
    )
    .set({ x: -70, y: 2290 });
  front
    .add(
      shape(
        frond(470, 84, (-28 * Math.PI) / 180, 0.22, seed + 3, 6),
        { fill: DAY.frondDark, rough: 6, rim: 4, seed: seed + 3 },
        'leaf2',
      ),
    )
    .set({ x: -60, y: 2180 });
  // 右下の草
  front
    .add(
      shape(
        frond(380, 64, (-118 * Math.PI) / 180, -0.2, seed + 4, 6),
        { fill: DAY.frond, rough: 6, rim: 4, seed: seed + 4 },
        'grass',
      ),
    )
    .set({ x: 1140, y: 2260 });
  // 右下から入りこむ流木
  front
    .add(
      shape(
        ribbon(
          [
            [0, 0],
            [-180, -30],
            [-330, -10],
          ],
          (u) => 64 - 20 * u,
        ),
        { fill: DAY.driftwood, rough: 7, rim: 6, seed: seed + 6 },
        'front-log',
      ),
    )
    .set({ x: 1180, y: 2150, rotation: -0.12 });
  // 貝がら
  front
    .add(
      shape(oval(26, 18, 0, 0, 24), { fill: '#f4d2c0', rough: 4, rim: 3, seed: seed + 5 }, 'shell'),
    )
    .set({ x: 640, y: 2120, rotation: 0.4 });
  return front;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function cast(seed: number): Rig[] {
  return CAST.map((look) => {
    return createFigure({ look, seed: hash(seed, look.name), name: look.name });
  });
}

function place(rig: Rig, x: number, y: number, s: number, i: number) {
  rig.set({ x, y, scaleX: s, scaleY: s });
  rig.data['baseY'] = y;
  rig.timeOffset = i * 431;
}

// ---------------------------------------------------------------------------
// 場面 2：同じ浜に寄って、昼。濡れて冷えた六人が流木に身を寄せる

function page2(ctx: DayContext): Plane[] {
  const seed = ctx.seed * 100 + 2;
  const mid = new Plane('p1:mid', { depth: 0.35 });
  mid.cache = true;
  const shore: Pt[] = [
    [-160, 1080],
    [300, 1120],
    [700, 1100],
    [1240, 1160],
  ];
  mid.add(
    shape(
      sandBetween(
        shore.map(([x, y]) => [x, y - 26] as Pt),
        1640,
      ),
      { fill: DAY.wet, rough: 12, rim: 9, seed: seed + 1 },
      'wet',
    ),
  );
  mid.add(
    shape(
      sandBetween(
        shore.map(([x, y]) => [x, y + 30] as Pt),
        1680,
      ),
      { fill: DAY.sand, rough: 13, rim: 10, seed: seed + 2 },
      'sand',
    ),
  );
  mid
    .add(
      shape(
        lumpy(380, 110, seed + 3, 0.1),
        { fill: DAY.sandLight, rough: 12, rim: 8, seed: seed + 3 },
        'sand-light',
      ),
    )
    .set({ x: 540, y: 1720, rotation: -0.03 });
  // 大きな流木（六人が身を寄せる）
  mid
    .add(
      shape(
        ribbon(
          [
            [0, 0],
            [260, -26],
            [560, -6],
            [820, -30],
          ],
          (u) => 70 - 18 * u,
        ),
        { fill: DAY.driftwood, rough: 8, rim: 6, seed: seed + 4 },
        'log',
      ),
    )
    .set({ x: 120, y: 1560, rotation: 0.02 });
  // 立てた流木の柱（空の枠を留める）
  mid.add(
    shape(
      ribbon(
        [
          [860, 1520],
          [872, 1200],
          [880, 830],
        ],
        (u) => 34 - 8 * u,
      ),
      { fill: DAY.trunk, rough: 6, rim: 4, seed: seed + 5 },
      'post',
    ),
  );
  // 遠くの椰子（左の端に少し）
  const p = palm(
    seed + 10,
    [
      [-30, 1200],
      [-10, 1000],
      [20, 860],
    ],
    [24, 850],
    [
      [-150, 210, 0.3],
      [-20, 230, 0.5],
      [30, 200, 0.6],
      [-90, 190, 0.2],
    ],
  );
  p.trunk.set({ scaleX: 1, scaleY: 1 });
  mid.add(p.trunk);
  const leaves = new Plane('p1:leaves', { depth: 0.36 });
  leaves.add(p.crown);
  const wv = new Plane('p1:waves', { depth: 0.34 });
  wv.add(
    waves(seed, [
      [260, 1086],
      [640, 1092],
      [980, 1128],
    ]),
  );

  // 空の枠と札
  const line = new Plane('p1:line', { depth: 0.48 });
  line.cache = true;
  const slot = line.add(emptySlot(seed + 20, 262, 345));
  slot.set({ x: 760, y: 1000, rotation: 0.035 });
  line.add(pin(seed + 21)).set({ x: 800, y: 822, rotation: -0.2 });
  const req = line.add(tag(beatText('B08').request, seed + 22));
  req.set({ x: 360, y: 940, rotation: -0.03 });
  line.add(pin(seed + 23)).set({ x: 205, y: 905, rotation: 0.25 });

  const chars = new Plane('p1:chars', { depth: 0.6 });
  const figs = cast(ctx.seed);
  const [amaraF, lukaF, futaF, mateoF, soyonF, noorF] = figs as [Rig, Rig, Rig, Rig, Rig, Rig];
  // 流木に座る後ろの列と、砂に座る前の列。Noor は流木の端に少し離れて
  place(mateoF, 330, 1560, 1.25, 0);
  place(amaraF, 520, 1540, 1.25, 1);
  place(noorF, 900, 1580, 1.18, 2);
  place(lukaF, 230, 1900, 1.62, 3);
  place(soyonF, 490, 1930, 1.62, 4);
  place(futaF, 750, 1900, 1.66, 5);
  const shiver = (r: Rig, pose: typeof POSES.cold, i: number) => {
    r.play(pose, { at: 0 });
    r.boil = { angle: 1.6, offset: 2.4 }; // 寒さで震える（コマごとの置き直しを強く）
    r.setLayer('look', POSES.look(i % 2 ? 5 : -5, 4), { at: 0 });
  };
  shiver(mateoF, POSES.coldSit, 0);
  shiver(amaraF, POSES.coldSit, 1);
  shiver(noorF, POSES.coldSit, 2);
  shiver(lukaF, POSES.coldSit, 3);
  shiver(soyonF, POSES.coldSit, 4);
  shiver(futaF, POSES.coldSit, 5);
  chars.add(mateoF, amaraF, noorF, lukaF, soyonF, futaF);

  const bandPlane = new Plane('p1:band', { depth: 0.8 });
  bandPlane.cache = true;
  bandPlane.add(band('B08', seed + 70, 430, 200, 0.02));

  const front = frontPlane('p1:front', seed + 80, [
    [-160, 2020],
    [400, 2070],
    [800, 2040],
    [1240, 2080],
  ]);
  const ground = groundPlane('p1:ground', seed + 90, 1620, DAY.sand);
  return [mid, wv, leaves, line, ground, chars, bandPlane, front];
}

// ---------------------------------------------------------------------------

export function createDay(stage: Stage, ctx: DayContext): Pager {
  const pages: PageDef[] = [
    { persist: PERSIST[0] as Record<string, Interpolatable>, build: () => page1(ctx) },
    { persist: PERSIST[1] as Record<string, Interpolatable>, build: () => page2(ctx) },
  ];
  // 層を大きく流して、めくりの途中で遠景（空・太陽・島・海）がのぞく時間を長くする
  const pager = new Pager(stage, { pages, config: { farDistance: 1.45, nearDistance: 1.95 } });
  persistent(pager, ctx.seed);
  return pager;
}

/** 空の枠の当たり（場面 1、止まっている時の設計空間の座標） */
export function hitsEmptySlot(x: number, y: number): boolean {
  const s = SLOT.empty;
  return Math.abs(x - s.x) < s.w / 2 + 30 && Math.abs(y - s.y) < s.h / 2 + 30;
}
