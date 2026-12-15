// 場所 4 つ（キット v1）。昼の 3 つ（浜・湧き水の岩場・林）は、めくりの「残る層」（空・太陽・遠い島・海）の
// 上に重ねるページの層として作る。夜の焚火の空き地は night.ts（createNight の empty）。
//
// 層の決まり（ART_BIBLE §6）：
//   奥（depth 0.3 前後、焼く）… 場所の大きな形。海を隠すなら、ここで隠す
//   動く層（0.32〜0.36、コマごとに焼く）… 葉の束、流れる水、波
//   地面（0.5〜0.55、焼く）… キャラが立つ面
//   キャラ（0.6）、語りの帯（0.8）、最前景（0.95、焼く）… 画面の端から入りこむ葉や岩
//
// 一つの場所は、場面ごとに「どこに何人立てるか」（SPOTS）を持つ。手前ほど大きい。

import { Group, hash, Pager, Plane, type Interpolatable, type Stage } from '@yoribi/stage';
import { frontPlane, groundPlane, PERSIST, persistent, sandBetween } from './day.ts';
import { DAY, darken, lighten } from './palette.ts';
import { coconutCup, driftwood, leafMat, palm, rock, shape, waves } from './props.ts';
import { blobUnion, frond, lumpy, ribbon, smoothClosed, type Pt } from './shapes.ts';

export const PLACES = ['beach', 'spring', 'grove'] as const;
export type PlaceKind = (typeof PLACES)[number];

export const PLACE_NAMES: Record<PlaceKind | 'night', string> = {
  beach: '浜',
  spring: '湧き水の岩場',
  grove: '林の寝床',
  night: '焚火の空き地',
};

/** キャラを立たせる場所（設計空間。足もとの位置と大きさ）。手前ほど大きい */
export interface Spot {
  x: number;
  y: number;
  s: number;
}

export const SPOTS: Record<PlaceKind, readonly Spot[]> = {
  beach: [
    { x: 300, y: 1560, s: 1.15 },
    { x: 640, y: 1480, s: 1.05 },
    { x: 900, y: 1600, s: 1.2 },
    { x: 220, y: 1930, s: 1.6 },
    { x: 560, y: 1990, s: 1.7 },
    { x: 880, y: 1960, s: 1.65 },
  ],
  spring: [
    { x: 260, y: 1450, s: 1.05 },
    { x: 860, y: 1460, s: 1.05 },
    { x: 560, y: 1640, s: 1.25 },
    { x: 200, y: 1940, s: 1.6 },
    { x: 560, y: 2010, s: 1.7 },
    { x: 900, y: 1950, s: 1.62 },
  ],
  grove: [
    { x: 300, y: 1500, s: 1.1 },
    { x: 760, y: 1480, s: 1.05 },
    { x: 520, y: 1640, s: 1.25 },
    { x: 220, y: 1960, s: 1.62 },
    { x: 560, y: 2010, s: 1.7 },
    { x: 890, y: 1950, s: 1.62 },
  ],
};

// ---------------------------------------------------------------------------
// 浜（G1 の場面 1 と同じ作り。綱と写真を除いた背景）

function beach(seed: number, pre: string): Plane[] {
  const shore: Pt[] = [
    [-160, 1100],
    [200, 1180],
    [520, 1330],
    [820, 1420],
    [1240, 1580],
  ];
  const mid = new Plane(`${pre}:mid`, { depth: 0.35 });
  mid.cache = true;
  mid.add(
    shape(
      sandBetween(
        shore.map(([x, y]) => [x, y - 30] as Pt),
        1760,
      ),
      { fill: DAY.wet, rough: 12, rim: 9, seed: seed + 1 },
      'wet',
    ),
  );
  mid.add(
    shape(
      sandBetween(
        shore.map(([x, y]) => [x, y + 26] as Pt),
        1800,
      ),
      { fill: DAY.sand, rough: 13, rim: 10, seed: seed + 2 },
      'sand',
    ),
  );
  mid.add(rock(seed + 5, 92)).set({ x: 420, y: 1330, rotation: 0.3 });
  mid.add(rock(seed + 6, 54, DAY.rockDark)).set({ x: 500, y: 1360 });
  mid.add(driftwood(seed + 7, 400, 38)).set({ x: 600, y: 1640, rotation: 0.05 });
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
  const leaves = new Plane(`${pre}:leaves`, { depth: 0.36 });
  leaves.add(p.crown);
  const wv = new Plane(`${pre}:waves`, { depth: 0.34 });
  wv.add(
    waves(seed, [
      [300, 1205, 0.3],
      [690, 1360, 0.3],
      [1000, 1470, 0.36],
    ]),
  );
  const ground = groundPlane(`${pre}:ground`, seed + 90, 1700, DAY.sand);
  const front = frontPlane(`${pre}:front`, seed + 80, [
    [-160, 2060],
    [300, 2040],
    [700, 2080],
    [1240, 2030],
  ]);
  return [mid, wv, leaves, ground, front];
}

// ---------------------------------------------------------------------------
// 湧き水の岩場（B04〜B06 水）：岩の壁の割れ目から水が落ち、小さな池にたまる

const STONE = {
  wall: '#a59184',
  wallDark: '#8c7a70',
  wallLight: '#bfae9f',
  moss: '#7f9e4c',
  mossDark: '#5f8640',
  earth: '#cfb488',
  earthDark: '#b99c70',
  pool: '#4f8fa6',
  poolLight: '#7fb8c2',
  falls: '#e9f2f0',
};

function spring(seed: number, pre: string): Plane[] {
  const back = new Plane(`${pre}:back`, { depth: 0.3 });
  back.cache = true;
  // 岩の壁：水平線を隠す。てっぺんはでこぼこ、真ん中に水の落ちる割れ目
  back.add(
    shape(
      smoothClosed(
        [
          [-220, 760],
          [-40, 640],
          [160, 690],
          [330, 560],
          [500, 650],
          [600, 610],
          [700, 660],
          [860, 540],
          [1060, 640],
          [1300, 600],
          [1300, 1400],
          [-220, 1400],
        ],
        8,
      ),
      { fill: STONE.wall, rough: 13, rim: 9, seed: seed + 1 },
      'wall',
    ),
  );
  // 岩の重なり（明るい面と暗い面を、ちぎった紙で）
  const slabs: [number, number, number, number, string][] = [
    [120, 900, 230, 150, STONE.wallLight],
    [420, 820, 150, 120, STONE.wallDark],
    [880, 860, 240, 170, STONE.wallLight],
    [1030, 1080, 180, 140, STONE.wallDark],
    [60, 1170, 200, 130, STONE.wallDark],
    [720, 1060, 120, 100, STONE.wallLight],
  ];
  slabs.forEach(([x, y, rx, ry, c], i) =>
    back
      .add(
        shape(
          lumpy(rx, ry, seed + 10 + i, 0.14),
          { fill: c, rough: 10, rim: 7, seed: seed + 10 + i },
          `slab${i}`,
        ),
      )
      .set({ x, y, rotation: (i % 2 ? 1 : -1) * 0.08 }),
  );
  // 苔
  const moss: [number, number, number][] = [
    [330, 680, 110],
    [860, 640, 130],
    [500, 740, 70],
    [180, 1040, 90],
    [980, 960, 110],
  ];
  moss.forEach(([x, y, r], i) =>
    back
      .add(
        shape(
          blobUnion([
            { cx: 0, cy: 0, rx: r, ry: r * 0.36 },
            { cx: -r * 0.4, cy: -r * 0.2, rx: r * 0.45, ry: r * 0.3 },
            { cx: r * 0.35, cy: -r * 0.18, rx: r * 0.4, ry: r * 0.28 },
          ]),
          { fill: i % 2 ? STONE.moss : STONE.mossDark, rough: 7, rim: 5, seed: seed + 30 + i },
          `moss${i}`,
        ),
      )
      .set({ x, y }),
  );
  // 割れ目（水の出口）
  back.add(
    shape(
      ribbon(
        [
          [600, 640],
          [610, 760],
          [596, 900],
        ],
        (u) => 46 - 20 * u,
      ),
      { fill: darken(STONE.wall, 0.35), rough: 5, rim: 3, seed: seed + 40 },
      'crack',
    ),
  );

  // 落ちる水：白い紙の細い帯が、8 コマ/秒で少しずつ下へずれる
  const falls = new Plane(`${pre}:falls`, { depth: 0.32 });
  const fg = falls.add(new Group('falls'));
  fg.cache = true;
  fg.cacheStepped = true;
  for (let i = 0; i < 3; i++) {
    const strip = fg.add(
      shape(
        ribbon(
          [
            [0, 0],
            [i * 6 - 6, 260],
            [i * 10 - 10, 520],
          ],
          (u) => 20 - i * 4 + 10 * u,
        ),
        {
          fill: i === 1 ? STONE.poolLight : STONE.falls,
          rough: 4,
          rim: 3,
          seed: seed + 50 + i,
          mottle: 0.4,
        },
        `fall${i}`,
      ),
    );
    strip.frameRate = 8;
    strip.animate((n, t) => {
      const k = Math.floor(t / 125) % 4;
      n.y = ((k + i) % 4) * 6;
      n.x = 598 + (i - 1) * 14 + ((k + i) % 2) * 2;
    });
    strip.y = 0;
    strip.set({ x: 598 + (i - 1) * 14, y: 0 });
  }
  fg.set({ y: 760 });

  // 池と、そのまわりの土（キャラの立つ面）
  const ground = new Plane(`${pre}:ground`, { depth: 0.45 });
  ground.cache = true;
  ground.add(
    shape(
      sandBetween(
        [
          [-180, 1230],
          [200, 1200],
          [600, 1250],
          [1000, 1210],
          [1260, 1240],
        ],
        2300,
      ),
      { fill: STONE.earth, rough: 13, rim: 10, seed: seed + 60 },
      'earth',
    ),
  );
  ground
    .add(
      shape(
        lumpy(380, 120, seed + 61, 0.08),
        { fill: STONE.earthDark, rough: 10, rim: 7, seed: seed + 61 },
        'bank',
      ),
    )
    .set({ x: 600, y: 1340 });
  ground
    .add(
      shape(
        lumpy(330, 96, seed + 62, 0.08),
        { fill: STONE.pool, rough: 9, rim: 8, seed: seed + 62, fiber: '#dcecec' },
        'pool',
      ),
    )
    .set({ x: 600, y: 1330 });
  (
    [
      [520, 1310],
      [700, 1350],
    ] as Pt[]
  ).forEach(([x, y], i) =>
    ground
      .add(
        shape(
          lumpy(i ? 90 : 120, 9, seed + 63 + i, 0.05),
          { fill: STONE.poolLight, rough: 4, rim: 2, seed: seed + 63 + i },
          `ripple${i}`,
        ),
      )
      .set({ x, y }),
  );
  // 池のふちの石と、水をくむ器
  ground.add(rock(seed + 70, 70, STONE.wallDark)).set({ x: 300, y: 1330, rotation: 0.2 });
  ground.add(rock(seed + 71, 56, STONE.wall)).set({ x: 920, y: 1350, rotation: -0.1 });
  ground.add(coconutCup(seed + 72)).set({ x: 830, y: 1430, rotation: -0.05 });
  ground.add(coconutCup(seed + 73, false)).set({ x: 360, y: 1440, rotation: 0.1 });
  ground
    .add(
      shape(
        lumpy(300, 80, seed + 74, 0.1),
        { fill: lighten(STONE.earth, 0.12), rough: 11, rim: 8, seed: seed + 74 },
        'earth-light',
      ),
    )
    .set({ x: 760, y: 1760, rotation: -0.04 });

  // 最前景：羊歯と岩
  const front = new Plane(`${pre}:front`, { depth: 0.95 });
  front.cache = true;
  front.add(rock(seed + 80, 190, STONE.wallDark)).set({ x: -30, y: 2150, rotation: 0.1 });
  front.add(rock(seed + 81, 150, STONE.wall)).set({ x: 1110, y: 2190, rotation: -0.2 });
  (
    [
      [-40, 2010, -52, 520, STONE.mossDark],
      [40, 2120, -24, 420, DAY.leaf],
      [1120, 2040, -128, 460, STONE.moss],
    ] as [number, number, number, number, string][]
  ).forEach(([x, y, a, L, c], i) =>
    front
      .add(
        shape(
          frond(L, 80, (a * Math.PI) / 180, 0.25, seed + 85 + i, 7),
          { fill: c, rough: 6, rim: 4, seed: seed + 85 + i },
          `fern${i}`,
        ),
      )
      .set({ x, y }),
  );
  return [back, falls, ground, front];
}

// ---------------------------------------------------------------------------
// 林の寝床（B10〜B12 眠る場所）：椰子と茂みの中、木もれ日の斑と、葉を重ねた寝床

const GROVE = {
  bush: '#4f7d3b',
  bushDark: '#3f6a34',
  bushLight: '#6f9a45',
  floor: '#c7a46c',
  floorDark: '#ad8a58',
  sun: '#ead193',
  vine: '#5d8a3e',
};

function grove(seed: number, pre: string): Plane[] {
  const back = new Plane(`${pre}:back`, { depth: 0.3 });
  back.cache = true;
  // 茂み：海を隠す大きな塊
  const bushes: [number, number, number, number, string][] = [
    [80, 900, 320, 260, GROVE.bushDark],
    [520, 830, 380, 250, GROVE.bush],
    [980, 880, 340, 280, GROVE.bushDark],
    [300, 1110, 360, 230, GROVE.bush],
    [820, 1120, 380, 240, GROVE.bushLight],
  ];
  bushes.forEach(([x, y, rx, ry, c], i) =>
    back
      .add(
        shape(
          blobUnion([
            { cx: 0, cy: 0, rx, ry },
            { cx: -rx * 0.55, cy: -ry * 0.35, rx: rx * 0.5, ry: ry * 0.6 },
            { cx: rx * 0.5, cy: -ry * 0.4, rx: rx * 0.5, ry: ry * 0.55 },
            { cx: 0, cy: -ry * 0.7, rx: rx * 0.45, ry: ry * 0.5 },
          ]),
          { fill: c, rough: 11, rim: 8, seed: seed + 1 + i },
          `bush${i}`,
        ),
      )
      .set({ x, y }),
  );
  // 奥の細い幹
  (
    [
      [180, 1250, 640, 26],
      [700, 1240, 600, 22],
      [950, 1260, 700, 30],
    ] as [number, number, number, number][]
  ).forEach(([x, y, h, w], i) =>
    back.add(
      shape(
        ribbon(
          [
            [x, y],
            [x + 12, y - h * 0.5],
            [x + 4, y - h],
          ],
          (u) => w - w * 0.3 * u,
        ),
        { fill: DAY.trunkDark, rough: 5, rim: 3, seed: seed + 20 + i },
        `stem${i}`,
      ),
    ),
  );

  // 椰子 2 本（手前の左右）。葉はコマごとに焼く
  const left = palm(
    seed + 30,
    [
      [60, 1760],
      [80, 1300],
      [130, 900],
      [180, 560],
    ],
    [182, 540],
    [
      [-170, 300, 0.3],
      [-110, 320, 0.4],
      [-40, 270, 0.6],
      [170, 300, -0.4],
      [110, 330, -0.2],
      [30, 250, 0.5],
    ],
  );
  const right = palm(
    seed + 50,
    [
      [1020, 1720],
      [1000, 1250],
      [950, 860],
      [900, 520],
    ],
    [898, 500],
    [
      [-160, 300, 0.3],
      [-100, 330, 0.4],
      [-30, 260, 0.6],
      [180, 290, -0.4],
      [120, 320, -0.2],
      [20, 240, 0.5],
    ],
  );
  const trunks = new Plane(`${pre}:trunks`, { depth: 0.4 });
  trunks.cache = true;
  trunks.add(left.trunk, right.trunk);
  // 垂れたつる
  (
    [
      [330, 560, 520],
      [740, 520, 460],
    ] as [number, number, number][]
  ).forEach((v, i) => {
    const [x, y, L] = v as [number, number, number];
    trunks.add(
      shape(
        ribbon(
          [
            [x, y],
            [x + 20, y + L * 0.5],
            [x - 6, y + L],
          ],
          () => 9,
        ),
        { fill: GROVE.vine, rough: 3, rim: 2, seed: seed + 70 + i },
        `vine${i}`,
      ),
    );
    trunks
      .add(
        shape(
          frond(70, 30, 1.2, 0.2, seed + 75 + i, 4),
          { fill: GROVE.bushLight, rough: 3, rim: 2, seed: seed + 75 + i },
          `vleaf${i}`,
        ),
      )
      .set({ x: x - 6, y: y + L });
  });
  const crowns = new Plane(`${pre}:leaves`, { depth: 0.42 });
  crowns.add(left.crown, right.crown);

  // 林の床と木もれ日
  const ground = new Plane(`${pre}:ground`, { depth: 0.5 });
  ground.cache = true;
  ground.add(
    shape(
      sandBetween(
        [
          [-180, 1300],
          [240, 1260],
          [620, 1310],
          [980, 1270],
          [1260, 1300],
        ],
        2300,
      ),
      { fill: GROVE.floor, rough: 13, rim: 10, seed: seed + 80 },
      'floor',
    ),
  );
  (
    [
      [260, 1450, 170, 50],
      [760, 1560, 220, 60],
      [420, 1820, 260, 70],
      [920, 1880, 150, 46],
      [140, 2080, 200, 56],
    ] as [number, number, number, number][]
  ).forEach(([x, y, rx, ry], i) =>
    ground
      .add(
        shape(
          lumpy(rx, ry, seed + 81 + i, 0.12),
          { fill: GROVE.sun, rough: 10, rim: 7, seed: seed + 81 + i, mottle: 0.5 },
          `dapple${i}`,
        ),
      )
      .set({ x, y, rotation: (i % 2 ? 1 : -1) * 0.05 }),
  );
  (
    [
      [620, 1380, 260, 26],
      [180, 1640, 200, 22],
    ] as [number, number, number, number][]
  ).forEach(([x, y, rx, ry], i) =>
    ground
      .add(
        shape(
          lumpy(rx, ry, seed + 90 + i, 0.1),
          { fill: GROVE.floorDark, rough: 8, rim: 5, seed: seed + 90 + i },
          `root${i}`,
        ),
      )
      .set({ x, y }),
  );
  // 葉を重ねた寝床 2 つ
  ground.add(leafMat(seed + 95, 360)).set({ x: 330, y: 1700, rotation: -0.04 });
  ground.add(leafMat(seed + 96, 300)).set({ x: 820, y: 1720, rotation: 0.05 });

  const front = new Plane(`${pre}:front`, { depth: 0.95 });
  front.cache = true;
  (
    [
      [-70, 2100, -60, 640, DAY.leaf],
      [-40, 2220, -22, 480, GROVE.bushDark],
      [1150, 2080, -122, 560, GROVE.bush],
      [1180, 2220, -150, 420, DAY.leaf],
    ] as [number, number, number, number, string][]
  ).forEach(([x, y, a, L, c], i) =>
    front
      .add(
        shape(
          frond(L, 110, (a * Math.PI) / 180, 0.3, seed + 100 + i, 7),
          { fill: c, rough: 7, rim: 5, seed: seed + 100 + i },
          `leaf${i}`,
        ),
      )
      .set({ x, y }),
  );
  return [back, trunks, crowns, ground, front];
}

/** 場所のページの層（キャラと文字を除く）。pre は層の名前の頭（p0 など） */
export function placePlanes(kind: PlaceKind, seed: number, pre: string): Plane[] {
  const s = hash(seed, kind) % 100000;
  switch (kind) {
    case 'beach':
      return beach(s, pre);
    case 'spring':
      return spring(s, pre);
    case 'grove':
      return grove(s, pre);
  }
}

/**
 * 場所を 1 枚だけのめくりとして出す（見本と、場面の土台）。
 * extra でそのページに層を足す（キャラ、文字）。時刻は morning / noon（太陽の位置）
 */
export function createPlace(
  stage: Stage,
  kind: PlaceKind,
  seed: number,
  extra: () => Plane[] = () => [],
  time: 'morning' | 'noon' = 'noon',
): Pager {
  const persist = PERSIST[time === 'morning' ? 0 : 1] as Record<string, Interpolatable>;
  const pager = new Pager(stage, {
    pages: [{ persist, build: () => [...placePlanes(kind, seed, 'p0'), ...extra()] }],
  });
  persistent(pager, seed);
  return pager;
}
