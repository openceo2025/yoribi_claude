// 六人の形（こけしや起き上がり小法師のような、円の頭と釣鐘の胴）。
//
// 部品は 10 個：脚×2、胴、腕×2、頭、髪、目×2、鼻。持ち物はソケットに持たせる（数えない）。
// 顔は正面を向く。見ている向きは、顔の骨（face）を動かして目と鼻を寄せて示す。
// 姿は「肌 × 髪の形と色 × 服の形と色と柄 × 持ち物」の組み合わせ（Look）。製品では組み合わせを乱数で選ぶ。
//
// 原点は足もとの地面。立ち姿の高さは約 290 単位（髪を入れて）。頭（髪を含む）が高さの約半分。

import {
  circle,
  ellipse,
  Group,
  Rig,
  roundRect,
  Shape,
  svg,
  blink,
  hash,
  type Idle,
  type Material,
  type Pose,
  type RigDef,
} from '@yoribi/stage';
import { paperCut, print, type InkLayer, type Pattern } from './inks.ts';
import { carve, lobed } from './shapes.ts';

// ---------------------------------------------------------------------------
// 組み合わせの部品

export const HEAD_R = 66;

/** 見本画面の指定で変える設定（?cheeks=1） */
export const FIGURE_SETTINGS = { cheeks: false };

export const SKINS = {
  /** 明るい桃 */
  peach: [{ ink: 'K', a: 0.5 }],
  /** 明るい、少し黄み */
  cream: [
    { ink: 'K', a: 0.42 },
    { ink: 'Y', a: 0.22 },
  ],
  /** 小麦 */
  wheat: [
    { ink: 'K', a: 0.85 },
    { ink: 'Y', a: 0.5 },
  ],
  /** 栗 */
  chestnut: [
    { ink: 'K', a: 0.9 },
    { ink: 'Y', a: 0.45 },
    { ink: 'R', a: 0.35 },
    { ink: 'N', a: 0.22 },
  ],
  /** 焦げ茶 */
  cocoa: [
    { ink: 'K', a: 0.9 },
    { ink: 'Y', a: 0.25 },
    { ink: 'R', a: 0.3 },
    { ink: 'N', a: 0.36 },
  ],
} as const satisfies Record<string, readonly InkLayer[]>;
export type Skin = keyof typeof SKINS;

/** 髪の形（頭の中心が原点、頭の半径 66）。前髪が額を覆い、見える顔は頭の下半分強。 */
export const HAIRS = {
  /** まっすぐ切りそろえたおかっぱ */
  bob: 'M -78 24 L -78 -14 C -78 -64 -44 -90 0 -90 C 44 -90 78 -64 78 -14 L 78 24 Q 66 28 56 22 L 56 -4 L -56 -4 L -56 22 Q -66 28 -78 24 Z',
  /** まるいもじゃもじゃ */
  puff: lobed(0, -48, 102, 60, 11, 0.1, 0.2),
  /** 短く刈って、てっぺんに一房 */
  tuft: 'M -72 10 C -80 -50 -46 -86 -8 -86 C -20 -104 -10 -124 18 -132 C 14 -114 10 -98 8 -86 C 46 -84 80 -50 72 10 L 60 -2 L 46 -14 L 30 -2 L 14 -14 L 0 -2 L -16 -14 L -32 -2 L -48 -14 L -62 -2 Z',
  /** 横に流した前髪 */
  swoop:
    'M -74 6 C -82 -56 -40 -92 6 -90 C 52 -88 82 -56 76 -4 L 80 32 Q 66 24 58 8 C 30 -6 -10 -12 -44 -28 C -54 -12 -62 0 -74 6 Z',
  /** てっぺんのお団子と、真ん中分け */
  bun: 'M -70 4 C -78 -56 -46 -84 -22 -88 A 30 30 0 1 1 22 -88 C 46 -84 78 -56 70 4 Q 60 -6 50 -16 C 30 -26 8 -22 0 -32 C -8 -22 -30 -26 -50 -16 Q -60 -6 -70 4 Z',
  /** つばの広い帽子 */
  hat: 'M -108 -14 Q -104 -34 -62 -40 C -60 -80 -32 -98 0 -98 C 32 -98 60 -80 62 -40 Q 104 -34 108 -14 Q 60 -2 0 -2 Q -60 -2 -108 -14 Z',
} as const;
export type Hair = keyof typeof HAIRS;

/** 服（胴）の形。胴の骨の座標（腰が原点、肩が y -112、裾が y +16）。 */
export const BODIES = {
  /** 釣鐘 */
  bell: 'M -34 -114 C -10 -120 10 -120 34 -114 C 54 -96 64 -50 74 4 Q 76 16 62 16 L -62 16 Q -76 16 -74 4 C -64 -50 -54 -96 -34 -114 Z',
  /** 樽（たまご） */
  round:
    'M 0 -116 C 44 -116 72 -76 72 -34 C 72 4 50 18 0 18 C -50 18 -72 4 -72 -34 C -72 -76 -44 -116 0 -116 Z',
  /** 肩の広い三角（ポンチョ） */
  poncho:
    'M -30 -116 L 30 -116 C 52 -100 82 -30 88 8 Q 88 16 78 16 L -78 16 Q -88 16 -88 8 C -82 -30 -52 -100 -30 -116 Z',
  /** まっすぐの上着 */
  tunic:
    'M -40 -116 Q 0 -124 40 -116 Q 58 -110 60 -90 L 64 6 Q 64 16 54 16 L -54 16 Q -64 16 -64 6 L -60 -90 Q -58 -110 -40 -116 Z',
  /** 足もとまでの長い衣 */
  long: 'M -32 -116 C -10 -122 10 -122 32 -116 C 50 -96 60 -40 66 26 Q 68 36 56 36 L -56 36 Q -68 36 -66 26 C -60 -40 -50 -96 -32 -116 Z',
} as const;
export type Body = keyof typeof BODIES;

export type Item = 'basket' | 'gourd' | 'shell' | 'berries' | 'none';

export interface Look {
  /** 表示名（場面の文字には使わない。名前の文字は場面の側） */
  name: string;
  skin: Skin;
  hair: Hair;
  hairInk: readonly InkLayer[];
  body: Body;
  bodyInk: readonly InkLayer[];
  /** 袖（腕）の版。省略で胴と同じ（柄は除く） */
  sleeveInk?: readonly InkLayer[];
  legInk: readonly InkLayer[];
  item: Item;
}

// ---------------------------------------------------------------------------
// 六人（席 1..6。名前と並びは指示書のまま）

export const CAST: readonly Look[] = [
  {
    name: 'Amara',
    skin: 'cocoa',
    hair: 'puff',
    hairInk: [{ ink: 'N', a: 0.95 }],
    body: 'poncho',
    bodyInk: [
      { ink: 'B', a: 0.9 },
      { ink: 'Y', pattern: { kind: 'zigzag', y: 0.62, height: 18, teeth: 9, width: 26 } },
    ],
    sleeveInk: [{ ink: 'B', a: 0.9 }],
    legInk: [{ ink: 'N', a: 0.85 }],
    item: 'basket',
  },
  {
    name: 'ルカ',
    skin: 'peach',
    hair: 'bob',
    hairInk: [{ ink: 'B' }, { ink: 'N', a: 0.35 }],
    body: 'round',
    bodyInk: [
      { ink: 'K', a: 0.55 },
      { ink: 'R', pattern: { kind: 'stripesH', spacing: 30, width: 15, phase: 8 } },
    ],
    sleeveInk: [{ ink: 'R' }],
    legInk: [{ ink: 'B', a: 0.85 }],
    item: 'gourd',
  },
  {
    name: 'ふうた',
    skin: 'wheat',
    hair: 'tuft',
    hairInk: [{ ink: 'R' }, { ink: 'N', a: 0.25 }],
    body: 'bell',
    bodyInk: [{ ink: 'Y' }],
    legInk: [{ ink: 'B' }],
    item: 'none',
  },
  {
    name: 'Mateo',
    skin: 'chestnut',
    hair: 'swoop',
    hairInk: [{ ink: 'N', a: 0.9 }],
    body: 'bell',
    bodyInk: [
      { ink: 'Y' },
      { ink: 'B', a: 0.8 },
      { ink: 'R', a: 0.85, pattern: { kind: 'dots', spacing: 34, r: 8 } },
    ],
    sleeveInk: [{ ink: 'Y' }, { ink: 'B', a: 0.8 }],
    legInk: [{ ink: 'R', a: 0.9 }],
    item: 'shell',
  },
  {
    name: 'ソヨン',
    skin: 'cream',
    hair: 'bun',
    hairInk: [{ ink: 'N' }, { ink: 'B', a: 0.4 }],
    body: 'tunic',
    bodyInk: [
      { ink: 'K', a: 0.7 },
      { ink: 'Y', a: 0.55 },
      { ink: 'B', a: 0.75, pattern: { kind: 'stripesV', spacing: 40, width: 12 } },
    ],
    sleeveInk: [
      { ink: 'K', a: 0.7 },
      { ink: 'Y', a: 0.55 },
    ],
    legInk: [{ ink: 'B', a: 0.9 }],
    item: 'berries',
  },
  {
    name: 'Noor',
    skin: 'chestnut',
    hair: 'hat',
    hairInk: [{ ink: 'Y' }, { ink: 'R', pattern: { kind: 'band', from: 0.5, to: 0.66 } }],
    body: 'long',
    bodyInk: [
      { ink: 'B', a: 0.55 },
      { ink: 'K', a: 0.55 },
      { ink: 'Y', pattern: { kind: 'stripesV', spacing: 34, width: 10 } },
    ],
    sleeveInk: [
      { ink: 'B', a: 0.55 },
      { ink: 'K', a: 0.55 },
    ],
    legInk: [{ ink: 'N', a: 0.85 }],
    item: 'none',
  },
];

// ---------------------------------------------------------------------------
// 骨

export const BONES: RigDef['bones'] = [
  { name: 'hip', x: 0, y: -36 },
  { name: 'body', parent: 'hip', length: -110 },
  { name: 'neck', parent: 'body', x: 0, y: -108, length: -30 },
  { name: 'head', parent: 'neck', x: 0, y: -64 },
  { name: 'face', parent: 'head', x: 0, y: 0 },
  { name: 'eyeL', parent: 'face', x: -28, y: 14 },
  { name: 'eyeR', parent: 'face', x: 28, y: 14 },
  { name: 'armL', parent: 'body', x: -42, y: -92, length: 76 },
  { name: 'armR', parent: 'body', x: 42, y: -92, length: 76 },
  { name: 'legL', parent: 'hip', x: -22, y: -4, length: 42 },
  { name: 'legR', parent: 'hip', x: 22, y: -4, length: 42 },
];

const ARM = 'M -15 0 A 15 15 0 0 1 15 0 L 12 64 A 12 12 0 0 1 -12 64 Z';

/** 部品の名前（10 個）。 */
export const PART_NAMES = [
  'legL',
  'legR',
  'body',
  'armL',
  'armR',
  'head',
  'hair',
  'eyeL',
  'eyeR',
  'nose',
] as const;

export interface FigureOptions {
  seed: number;
  name?: string;
  /** 待機動作。既定 true */
  idle?: boolean;
  /** 白抜き（後ろの景色を抜く）。既定 true */
  knockout?: boolean;
}

function skinLayers(look: Look): InkLayer[] {
  return SKINS[look.skin].map((l) => ({ ...l }));
}

/** 姿（Look）からリグの定義を作る。 */
export function figureDef(look: Look, seed: number, knockout = true): RigDef {
  const s = (k: string) => hash(seed, k);
  const P = (layers: readonly InkLayer[], grain = 1): Material =>
    print(layers, knockout ? { base: 'over', grain } : { grain });
  // 目と鼻は肌の上に刷り重ねる（白抜きにしない）
  const O = (layers: readonly InkLayer[]): Material => print(layers);
  const skin = skinLayers(look);
  const sleeve = look.sleeveInk ?? look.bodyInk.filter((l) => !l.pattern);
  // 腕は袖の色、先（手）は肌
  const armInk: InkLayer[] = [
    ...sleeve.map((l) => ({ ...l, pattern: { kind: 'band', from: 0, to: 0.66 } as Pattern })),
    ...skin.map((l) => ({ ...l, pattern: { kind: 'band', from: 0.66, to: 1 } as Pattern })),
  ];
  // ほお（目の外側の下に、ごく薄い朱）。決まり（目・目・鼻）の外なので、既定は無し（?cheeks=1 で出す）
  const headInk: InkLayer[] = [...skin];
  if (FIGURE_SETTINGS.cheeks)
    headInk.push({
      ink: 'R',
      a: 0.2,
      pattern: {
        kind: 'spots',
        points: [
          [-40, 34, 13, 9],
          [40, 34, 13, 9],
        ],
      },
    });
  return {
    bones: BONES,
    parts: [
      {
        name: 'legL',
        bone: 'legL',
        path: carve(roundRect(32, 48, 16, 0, 18), s('legL'), { amp: 1 }),
        material: P(look.legInk),
        z: 0,
      },
      {
        name: 'legR',
        bone: 'legR',
        path: carve(roundRect(32, 48, 16, 0, 18), s('legR'), { amp: 1 }),
        material: P(look.legInk),
        z: 0,
      },
      {
        name: 'body',
        bone: 'body',
        path: carve(svg(BODIES[look.body]), s('body'), { amp: 1.6 }),
        material: P(look.bodyInk),
        z: 2,
      },
      {
        name: 'armL',
        bone: 'armL',
        path: carve(svg(ARM), s('armL'), { amp: 1 }),
        material: P(armInk),
        z: 3,
      },
      {
        name: 'armR',
        bone: 'armR',
        path: carve(svg(ARM), s('armR'), { amp: 1 }),
        material: P(armInk),
        z: 3,
      },
      {
        name: 'head',
        bone: 'head',
        path: carve(circle(HEAD_R), s('head'), { amp: 1.4 }),
        material: P(headInk, 0.35),
        z: 4,
      },
      {
        name: 'hair',
        bone: 'head',
        path: carve(svg(HAIRS[look.hair]), s('hair'), { amp: 1.6 }),
        material: P(look.hairInk, 0.5),
        z: 5,
      },
      {
        name: 'eyeL',
        bone: 'eyeL',
        path: carve(ellipse(6.5, 8.5), s('eyeL'), { amp: 0.4, step: 2 }),
        material: O([{ ink: 'N' }]),
        z: 6,
      },
      {
        name: 'eyeR',
        bone: 'eyeR',
        path: carve(ellipse(6.5, 8.5), s('eyeR'), { amp: 0.4, step: 2 }),
        material: O([{ ink: 'N' }]),
        z: 6,
      },
      {
        name: 'nose',
        bone: 'face',
        path: carve(ellipse(7, 5, 0, 30), s('nose'), { amp: 0.4, step: 2 }),
        material: O([{ ink: 'R', a: 0.55 }]),
        z: 6,
      },
    ],
    sockets: [
      { name: 'handL', bone: 'armL', x: 0, y: 70, z: 7 },
      { name: 'handR', bone: 'armR', x: 0, y: 70, z: 7 },
      { name: 'lap', bone: 'body', x: 0, y: -20, z: 8 },
      { name: 'over', bone: 'body', x: 0, y: -300, z: 8 },
      { name: 'ground', bone: 'hip', x: 0, y: 36, z: -1 },
    ],
  };
}

// ---------------------------------------------------------------------------
// 待機動作：やわらかい伸び縮み（呼吸）、首のかしげ、まばたき、視線

function softBreath(): Idle {
  return (t, seed) => {
    const ph = (seed % 997) / 997;
    const s = Math.sin((t / 3300 + ph) * Math.PI * 2);
    const s2 = Math.sin((t / 3300 + ph) * Math.PI * 2 - 0.9);
    return {
      bones: {
        body: { sy: 1 + 0.03 * s, sx: 1 - 0.018 * s },
        head: { y: -1.5 * s2, angle: 0 },
        armL: 1.6 * s2,
        armR: -1.6 * s2,
      },
    };
  };
}

function headSway(): Idle {
  return (t, seed) => {
    const ph = ((seed >>> 8) % 991) / 991;
    return { bones: { neck: 2.4 * Math.sin((t / 4700 + ph) * Math.PI * 2) } };
  };
}

/** 視線：ときどき、ゆっくり左右へ。 */
function gaze(): Idle {
  return (t, seed) => {
    const ph = ((seed >>> 4) % 983) / 983;
    const u = Math.sin((t / 6100 + ph) * Math.PI * 2);
    const x = 5 * Math.sign(u) * Math.min(1, Math.abs(u) * 2.2);
    return { bones: { face: { x } } };
  };
}

// ---------------------------------------------------------------------------
// 持ち物（ソケットに付ける小さな刷りもの）

export function itemNode(item: Item, seed: number): Group | null {
  if (item === 'none') return null;
  const g = new Group(`item-${item}`);
  const P = (l: InkLayer[]) => print(l, { base: 'over' });
  if (item === 'basket') {
    g.add(
      new Shape(
        carve(svg('M -40 0 L 40 0 L 30 46 Q 0 56 -30 46 Z'), hash(seed, 'basket')),
        P([
          { ink: 'Y', a: 0.9 },
          { ink: 'R', a: 0.8, pattern: { kind: 'stripesH', spacing: 14, width: 6 } },
        ]),
        'basket',
      ),
    ).set({ y: -6 });
    g.add(
      new Shape(
        carve(svg('M -32 2 Q 0 -44 32 2 L 24 2 Q 0 -30 -24 2 Z'), hash(seed, 'handle')),
        P([
          { ink: 'R', a: 0.8 },
          { ink: 'Y', a: 0.9 },
        ]),
        'handle',
      ),
    ).set({ y: -6 });
  } else if (item === 'gourd') {
    g.add(
      new Shape(
        carve(
          svg(
            'M -8 -64 L 8 -64 L 8 -46 C 30 -40 30 -14 16 -4 C 34 6 34 40 0 44 C -34 40 -34 6 -16 -4 C -30 -14 -30 -40 -8 -46 Z',
          ),
          hash(seed, 'gourd'),
        ),
        P([{ ink: 'Y' }, { ink: 'R', a: 0.45 }]),
        'gourd',
      ),
    );
  } else if (item === 'shell') {
    g.add(
      new Shape(
        carve(
          svg('M 0 -26 C 22 -26 34 -6 30 14 L -30 14 C -34 -6 -22 -26 0 -26 Z'),
          hash(seed, 'shell'),
        ),
        P([
          { ink: 'K' },
          { ink: 'R', a: 0.7, pattern: { kind: 'stripesV', spacing: 14, width: 5 } },
        ]),
        'shell',
      ),
    );
  } else if (item === 'berries') {
    // 手のひらの小さな実（1 つ。へたは藍）
    const pts: [number, number][] = [[0, 0]];
    g.add(
      new Shape(
        carve(svg('M -3 -14 L 3 -14 L 9 -26 L 4 -26 Z'), hash(seed, 'stem'), { amp: 0.3, step: 2 }),
        P([{ ink: 'B' }, { ink: 'Y', a: 0.6 }]),
        'stem',
      ),
    );
    pts.forEach(([x, y], i) =>
      g
        .add(
          new Shape(
            carve(circle(15), hash(seed, 'berry', i), { amp: 0.6, step: 3 }),
            P([{ ink: 'Y' }, { ink: 'R', a: 0.75 }]),
            `berry${i}`,
          ),
        )
        .set({ x, y }),
    );
  }
  return g;
}

/** 六人の 1 人（または任意の組み合わせ）のリグを作る。 */
export function createFigure(look: Look, o: FigureOptions): Rig {
  const rig = new Rig(figureDef(look, o.seed, o.knockout ?? true), o.name ?? look.name);
  rig.interactive = true;
  if (o.idle ?? true) {
    rig.addIdle(softBreath());
    rig.addIdle(headSway());
    rig.addIdle(gaze());
    rig.addIdle(blink({ bones: ['eyeL', 'eyeR'], interval: 3800, duration: 150 }));
  }
  return rig;
}

// ---------------------------------------------------------------------------
// 自分の印：手首に紐で結んだ、小さな朱の札（星を白く抜いてある）。腕と一緒に揺れる

const STAR = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 6 : 13;
    pts.push(`${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')} Z`;
})();

export function selfMark(seed: number): Group {
  const g = new Group('self-mark');
  g.add(
    new Shape(
      carve(svg('M -2 0 L 2 0 L 3 34 L -3 34 Z'), hash(seed, 'thread'), { amp: 0.5, step: 3 }),
      print([{ ink: 'N', a: 0.8 }]),
      'thread',
    ),
  );
  g.add(
    new Shape(
      carve(roundRect(50, 58, 8, 0, 60), hash(seed, 'tag'), { amp: 0.8, step: 3 }),
      print([{ ink: 'R' }], { base: 'over' }),
      'tag',
    ),
  );
  g.add(
    new Shape(carve(svg(STAR), hash(seed, 'star'), { amp: 0.4, step: 2 }), paperCut(), 'star'),
  ).set({ y: 62 });
  g.animate((n, t) => {
    n.rotation = 0.16 * Math.sin(t / 820) + 0.05 * Math.sin(t / 310);
  });
  return g;
}

/** 六人の部品の数（試験用）。 */
export function partCount(look: Look): number {
  return figureDef(look, 1).parts.length;
}

// ---------------------------------------------------------------------------
// ポーズ（角度は度、正は時計回り。腕は下向きが 0。右腕を外へ上げるのは負、左腕は正）

/** 座るとき：脚を前へ投げ出す（正面から見て、裾の前に足先がのぞく） */
const LEGS_FRONT = {
  legL: { angle: 56, y: -28 },
  legR: { angle: -56, y: -28 },
} as const;
const LEGS_ORDER = { legL: 2.5, legR: 2.5 } as const;

export const POSES = {
  stand: { bones: { armL: 10, armR: -10 } },
  /** 重心を片足に。頭を少しかしげる */
  standLean: {
    root: { angle: 2 },
    bones: { hip: { x: 4 }, body: -3, neck: 6, armL: 14, armR: -6, legL: -4, legR: 3 },
  },
  standShy: {
    bones: { body: 2, neck: -7, armL: -14, armR: 18, legL: 3, legR: -2 },
  },
  /** 座る（正面から見て、脚を前へ投げ出す） */
  sit: {
    root: { y: 34 },
    bones: { body: { sy: 0.97 }, armL: 22, armR: -22, ...LEGS_FRONT },
    order: LEGS_ORDER,
  },
  /** 指さして見上げる（右腕を上へ） */
  pointUp: {
    root: { angle: -2 },
    bones: {
      body: -4,
      neck: -6,
      face: { y: -10, x: 6 },
      armR: { angle: -128, sy: 1.12 },
      armL: 16,
      legL: -3,
      legR: 4,
    },
  },
  /** 腹をおさえて座りこむ */
  holdBelly: {
    root: { y: 34 },
    bones: {
      body: { angle: 4, sy: 0.94, sx: 1.04 },
      neck: 9,
      face: { y: 8, x: -3 },
      eyeL: { sy: 0.35 },
      eyeR: { sy: 0.35 },
      armL: -44,
      armR: 40,
      legL: { angle: 48, y: -26 },
      legR: { angle: -66, y: -28 },
    },
    order: LEGS_ORDER,
  },
  /** 波打ち際で拾う（かがむ） */
  pick: {
    root: { angle: 4 },
    bones: {
      hip: { y: 6 },
      body: { angle: 22, sy: 0.96 },
      neck: 10,
      face: { y: 8, x: 8 },
      armR: -28,
      armL: -8,
      legL: -8,
      legR: 10,
    },
  },
  /** 手のひらの実を見る */
  palm: {
    bones: {
      body: 3,
      neck: 8,
      face: { y: 10, x: 10 },
      armR: 38,
      armL: 12,
      legL: 4,
      legR: -2,
    },
  },
  /** 座って海を見る（顔を横へ） */
  seaGaze: {
    root: { y: 34 },
    bones: {
      body: { angle: -3, sy: 0.97 },
      neck: -5,
      face: { x: 16, y: -3 },
      armL: -30,
      armR: 30,
      legL: { angle: 62, y: -28 },
      legR: { angle: -46, y: -26 },
    },
    order: LEGS_ORDER,
  },
  /** 両手で頭の上に掲げる */
  holdUp: {
    root: { y: -4 },
    bones: {
      body: { sy: 1.04, sx: 0.98 },
      neck: -3,
      face: { y: -8 },
      armL: 150,
      armR: -150,
      legL: -4,
      legR: 4,
    },
  },
  /** 肩をすくめて体を抱く（冷えて） */
  huddle: {
    root: { y: 34 },
    bones: {
      body: { sy: 0.92, sx: 1.06 },
      neck: { y: 6, angle: 3 },
      face: { y: 6 },
      armL: -52,
      armR: 52,
      legL: { angle: 30, y: -30 },
      legR: { angle: -30, y: -30 },
    },
    order: LEGS_ORDER,
  },
  /** 小さく跳ねて喜ぶ（反応） */
  cheer: {
    root: { y: -10 },
    bones: { body: { sy: 1.05, sx: 0.97 }, armL: 120, armR: -120, neck: 3 },
  },
} as const satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;
