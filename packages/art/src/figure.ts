// ちぎり絵の人形。正面向き、2 頭身。部品は 10 個（髪、顔、胴、腕×2、脚×2、目×2、鼻）。
// 姿は「肌の色 × 髪の形と色 × 服の形と色 × 持ち物」の組み合わせで決まる（Look）。
// 製品では組み合わせをランダムに選ぶので、どの組み合わせでも成り立つように作る。
//
// 骨（原点は足もとの地面、y は下向き）
//   hip ─ torso ─ neck ─ look ─ eyeL / eyeR
//      │        ├ armL / armR
//      ├ legL / legR

import {
  blink,
  breathe,
  hash,
  Rig,
  Shape,
  sway,
  type Material,
  type PartDef,
  type RigDef,
} from '@yoribi/stage';
import { WASHI, darken, lighten } from './palette.ts';
import {
  blobUnion,
  body,
  faceWindow,
  fromPoints,
  oval,
  strip,
  type Blob,
  type Pt,
} from './shapes.ts';
import { washi, type WashiOptions } from './washi.ts';

// ---------------------------------------------------------------------------
// 部品の種類

export type HairStyle = 'puff' | 'tuft' | 'bowl' | 'crop' | 'bun' | 'hood';
export type BodyStyle = 'pear' | 'jacket' | 'bell' | 'long' | 'poncho' | 'robe';
export type ItemKind = 'scarf' | 'bag' | 'hat' | 'leaf' | 'beads' | 'band' | 'none';

export interface Look {
  name: string;
  skin: string;
  hair: { style: HairStyle; color: string };
  clothes: { style: BodyStyle; color: string };
  /** 持ち物ひとつ（部品の数には数えない） */
  item: { kind: ItemKind; color: string };
  /** 自分のキャラ：紙の台紙（縁の白が太い） */
  self?: boolean;
}

/** 頭の中心から見た寸法 */
export const HEAD = { rx: 64, ry: 60 };
const HEAD_Y = -60; // 首の骨から頭の中心まで

interface HairDef {
  blobs: Blob[];
  /** 前髪の線（頭の中心の座標で、x → y） */
  fringe: (x: number) => number;
  /** 顔の窓の大きさ（頭より少し小さくすると、横に髪がかかる） */
  face?: { rx: number; ry: number };
}

const HAIR: Record<HairStyle, HairDef> = {
  // 大きな丸いふくらみ
  puff: {
    blobs: [
      { cx: 0, cy: -24, rx: 84, ry: 76 },
      { cx: -70, cy: -46, rx: 38, ry: 38 },
      { cx: 70, cy: -46, rx: 38, ry: 38 },
      { cx: -38, cy: -96, rx: 38, ry: 34 },
      { cx: 38, cy: -96, rx: 38, ry: 34 },
      { cx: 0, cy: -108, rx: 34, ry: 30 },
      { cx: -82, cy: 2, rx: 34, ry: 38 },
      { cx: 82, cy: 2, rx: 34, ry: 38 },
    ],
    fringe: (x) => -20 + 5 * Math.cos(x / 9),
    face: { rx: 58, ry: 58 },
  },
  // 立った毛の束（頭のてっぺんに 3 本）
  tuft: {
    blobs: [
      { cx: 0, cy: -14, rx: 68, ry: 56 },
      { cx: -26, cy: -66, rx: 20, ry: 34 },
      { cx: 6, cy: -78, rx: 18, ry: 38 },
      { cx: 36, cy: -62, rx: 18, ry: 30 },
    ],
    fringe: (x) => -14 - 10 * Math.abs(Math.sin(x / 14)) + x * 0.12,
  },
  // おかっぱ（耳の下まで）
  bowl: {
    blobs: [
      { cx: 0, cy: -8, rx: 74, ry: 66 },
      { cx: -46, cy: 24, rx: 30, ry: 30 },
      { cx: 46, cy: 24, rx: 30, ry: 30 },
    ],
    fringe: (x) => -10 + 3 * Math.cos(x / 6),
    face: { rx: 54, ry: 58 },
  },
  // 短く、横に流した前髪
  crop: {
    blobs: [
      { cx: 4, cy: -20, rx: 68, ry: 50 },
      { cx: 40, cy: -40, rx: 40, ry: 30 },
    ],
    fringe: (x) => -26 + x * 0.22 + 4 * Math.sin(x / 11),
  },
  // てっぺんにお団子
  bun: {
    blobs: [
      { cx: 0, cy: -12, rx: 68, ry: 56 },
      { cx: 0, cy: -84, rx: 34, ry: 30 },
    ],
    fringe: (x) => -18 + 8 * Math.abs(Math.sin(x / 26)),
  },
  // 頭巾（先が少しとがる）
  hood: {
    blobs: [
      { cx: 0, cy: -2, rx: 84, ry: 80 },
      { cx: 10, cy: -64, rx: 40, ry: 44 },
      { cx: 0, cy: 46, rx: 76, ry: 34 },
    ],
    fringe: (x) => -18 + 2 * Math.cos(x / 10),
    face: { rx: 52, ry: 54 },
  },
};

interface BodyDef {
  top: number;
  bottom: number;
  h: number;
  bulge: number;
  hem: number;
  /** 裾の位置（腰の骨から。大きいほど丈が長い） */
  hemY: number;
}

const BODY: Record<BodyStyle, BodyDef> = {
  // 洋梨：下がふくらむ、膝上丈
  pear: { top: 80, bottom: 134, h: 120, bulge: 0.14, hem: 0.06, hemY: 8 },
  // 丈の短い上着：脚がよく見える、四角に近い豆形
  jacket: { top: 104, bottom: 112, h: 100, bulge: 0.16, hem: 0.04, hemY: -12 },
  // 釣鐘：肩が細く裾が広い
  bell: { top: 66, bottom: 156, h: 120, bulge: -0.02, hem: 0.12, hemY: 10 },
  // 長い羽織：足首まで
  long: { top: 92, bottom: 118, h: 150, bulge: 0.06, hem: 0.04, hemY: 38 },
  // ポンチョ：肩から大きく広がる、短め
  poncho: { top: 118, bottom: 176, h: 108, bulge: -0.08, hem: 0.16, hemY: -2 },
  // ゆったりした長衣：ふくらんだ豆形で、すねまで
  robe: { top: 90, bottom: 124, h: 140, bulge: 0.24, hem: 0.08, hemY: 26 },
};

// ---------------------------------------------------------------------------

export const BONES: RigDef['bones'] = [
  { name: 'hip', x: 0, y: -44 },
  { name: 'legL', parent: 'hip', x: -21, y: -2, angle: 4, length: 44 },
  { name: 'legR', parent: 'hip', x: 21, y: -2, angle: -4, length: 44 },
  { name: 'torso', parent: 'hip', length: -100 },
  { name: 'armL', parent: 'torso', x: -38, y: -86, angle: 22, length: 62 },
  { name: 'armR', parent: 'torso', x: 38, y: -86, angle: -22, length: 62 },
  { name: 'neck', parent: 'torso', x: 0, y: -100, length: -60 },
  { name: 'look', parent: 'neck', x: 0, y: HEAD_Y },
  { name: 'eyeL', parent: 'look', x: -28, y: 14 },
  { name: 'eyeR', parent: 'look', x: 28, y: 14 },
];

/** 部品の数として数えるもの（差し替え用・持ち物・台紙は数えない） */
export const COUNTED_PARTS = [
  'legL',
  'legR',
  'torso',
  'armL',
  'armR',
  'hair',
  'face',
  'eyeL',
  'eyeR',
  'nose',
] as const;

export interface FigureOptions {
  look: Look;
  seed: number;
  name?: string;
  /** 素材を作る（夜は光を読む素材に替える） */
  paper?: (o: WashiOptions) => Material;
  idle?: boolean;
  /** 頭（髪・顔）にも paper を使うか。既定 false（夜の光の重ねは服と手足だけ） */
  paperHead?: boolean;
  /**
   * コマごとに焼くか。既定は paper を渡していなければ true。
   * 光を読む素材でも、光をコマごとに一度だけ data に置く作り（夜の steppedLight）なら true にしてよい。
   */
  cache?: boolean;
}

function translate(path: ReturnType<typeof oval>, dx: number, dy: number) {
  return { contours: path.contours.map((c) => c.map((v, i) => v + (i % 2 === 0 ? dx : dy))) };
}

/** 閉じた目：下向きの小さな弧（やさしく閉じた目） */
function closedEye(): ReturnType<typeof oval> {
  const pts: Pt[] = [];
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (i / n);
    pts.push([-9 * Math.cos(a), 2 + 4 * Math.sin(a)]);
  }
  for (let i = n; i >= 0; i--) {
    const a = Math.PI * (i / n);
    pts.push([-9 * Math.cos(a) * 0.8, 2 + 4 * Math.sin(a) - 3.6]);
  }
  return fromPoints(pts);
}

/** 笑って閉じた目：上向きの弧 */
function happyEye(): ReturnType<typeof oval> {
  const p = closedEye();
  return { contours: p.contours.map((c) => c.map((v, i) => (i % 2 === 1 ? -v + 2 : v))) };
}

export function figureDef(o: FigureOptions): RigDef {
  const L = o.look;
  const paper = o.paper ?? washi;
  const headPaper = o.paperHead ? paper : washi;
  const self = L.self === true;
  const sd = (k: string) => hash(o.seed, k);
  // 自分のキャラは、縁の白（台紙）が太い
  const mount = {};
  const skinM = (s: number, extra: Partial<WashiOptions> = {}) =>
    paper({ fill: L.skin, rough: 5, rim: 2.4, seed: s, ...mount, ...extra });
  const hairDef = HAIR[L.hair.style];
  const bodyDef = BODY[L.clothes.style];
  const face = hairDef.face ?? { rx: HEAD.rx - 2, ry: HEAD.ry };

  const hairPath = translate(blobUnion(hairDef.blobs), 0, HEAD_Y);
  const facePath = translate(faceWindow(face.rx, face.ry, hairDef.fringe), 0, HEAD_Y);
  const backPath = translate(
    blobUnion([...hairDef.blobs, { cx: 0, cy: 0, rx: HEAD.rx, ry: HEAD.ry + 2 }]),
    0,
    HEAD_Y,
  );
  const eye = oval(6.5, 8.5, 0, 0, 16);
  const nose = oval(6, 4.4, 0, 0, 14);
  const arm = strip(0, 0, 0, 56, 22, 31);
  const leg = strip(0, 0, 0, 40, 34, 32);
  const torso = body(bodyDef.top, bodyDef.bottom, bodyDef.h, bodyDef.hemY, {
    bulge: bodyDef.bulge,
    hem: bodyDef.hem,
  });

  const cloth = L.clothes.color;
  const limb = L.clothes.style === 'poncho' ? L.skin : darken(cloth, 0.12);
  const legColor = darken(cloth, 0.32);
  const ink = WASHI.sumi;

  const parts: PartDef[] = [
    {
      name: 'legL',
      bone: 'legL',
      path: leg,
      material: paper({ fill: legColor, rough: 4.5, rim: 1.8, seed: sd('legL'), ...mount }),
      z: -2,
    },
    {
      name: 'legR',
      bone: 'legR',
      path: leg,
      material: paper({ fill: legColor, rough: 4.5, rim: 1.8, seed: sd('legR'), ...mount }),
      z: -2,
    },
    {
      name: 'armL',
      bone: 'armL',
      path: arm,
      material: paper({ fill: limb, rough: 4.5, rim: 1.8, seed: sd('armL'), ...mount }),
      z: 1,
    },
    {
      name: 'armR',
      bone: 'armR',
      path: arm,
      material: paper({ fill: limb, rough: 4.5, rim: 1.8, seed: sd('armR'), ...mount }),
      z: 1,
    },
    {
      name: 'torso',
      bone: 'torso',
      path: torso,
      material: paper({ fill: cloth, rough: 7, rim: 3.4, seed: sd('torso'), ...mount }),
      z: 0,
    },
    {
      name: 'hair',
      bone: 'neck',
      path: hairPath,
      material: headPaper({ fill: L.hair.color, rough: 7, rim: 3.4, seed: sd('hair'), ...mount }),
      z: 2,
    },
    {
      name: 'hairBack',
      bone: 'neck',
      path: backPath,
      material: headPaper({
        fill: L.hair.color,
        rough: 7,
        rim: 3.4,
        seed: sd('hairBack'),
        ...mount,
      }),
      z: 2,
      visible: false,
    },
    {
      name: 'face',
      bone: 'neck',
      path: facePath,
      material: skinM(sd('face')),
      z: 3,
    },
    {
      name: 'eyeL',
      bone: 'eyeL',
      path: eye,
      material: paper({ fill: ink, noRim: true, mottle: 0, fibers: 0, seed: sd('eyeL') }),
      z: 5,
    },
    {
      name: 'eyeR',
      bone: 'eyeR',
      path: eye,
      material: paper({ fill: ink, noRim: true, mottle: 0, fibers: 0, seed: sd('eyeR') }),
      z: 5,
    },
    {
      name: 'eyeLc',
      bone: 'eyeL',
      path: closedEye(),
      material: paper({ fill: ink, noRim: true, mottle: 0, fibers: 0, seed: sd('eyeLc') }),
      z: 5,
      visible: false,
    },
    {
      name: 'eyeRc',
      bone: 'eyeR',
      path: closedEye(),
      material: paper({ fill: ink, noRim: true, mottle: 0, fibers: 0, seed: sd('eyeRc') }),
      z: 5,
      visible: false,
    },
    {
      name: 'eyeLh',
      bone: 'eyeL',
      path: happyEye(),
      material: paper({ fill: ink, noRim: true, mottle: 0, fibers: 0, seed: sd('eyeLh') }),
      z: 5,
      visible: false,
    },
    {
      name: 'eyeRh',
      bone: 'eyeR',
      path: happyEye(),
      material: paper({ fill: ink, noRim: true, mottle: 0, fibers: 0, seed: sd('eyeRh') }),
      z: 5,
      visible: false,
    },
    {
      name: 'nose',
      bone: 'look',
      path: translate(nose, 0, 30),
      material: paper({
        fill: darken(L.skin, 0.2),
        noRim: true,
        mottle: 0,
        fibers: 0,
        seed: sd('nose'),
      }),
      z: 5,
    },
  ];

  // 自分のキャラ：部品ごとに一回り大きな白い紙（台紙）を後ろに敷く。輪郭の外側だけが白く縁どられる
  if (self) {
    for (const p of [...parts]) {
      if (!['legL', 'legR', 'armL', 'armR', 'torso', 'hair', 'face'].includes(p.name)) continue;
      parts.push({
        ...p,
        name: `${p.name}Mount`,
        material: paper({
          fill: '#f7eedb',
          fiber: '#f6ecd6',
          rough: 8,
          rim: 12,
          mottle: 0.3,
          fibers: 0.2,
          seed: sd(`${p.name}Mount`),
        }),
        z: -10,
      });
    }
  }

  return {
    bones: BONES,
    parts,
    sockets: [
      { name: 'handL', bone: 'armL', x: 0, y: 60, z: 6 },
      { name: 'handR', bone: 'armR', x: 0, y: 60, z: 6 },
      { name: 'hat', bone: 'neck', x: 0, y: HEAD_Y, z: 4 },
      { name: 'chest', bone: 'torso', x: 0, y: -96, z: 1 },
      { name: 'side', bone: 'torso', x: 0, y: -40, z: 0.5 },
    ],
  };
}

/** 持ち物（部品の数には数えない）。ソケットに付ける Node の形と素材 */
export interface ItemPart {
  socket: string;
  path: ReturnType<typeof oval>;
  material: Material;
  x?: number;
  y?: number;
  rotation?: number;
  z?: number;
}

export function itemParts(
  look: Look,
  seed: number,
  paper: (o: WashiOptions) => Material = washi,
): ItemPart[] {
  const m = (s: string, fill = look.item.color, extra: Partial<WashiOptions> = {}) =>
    paper({ fill, rough: 4.5, rim: 2.4, seed: hash(seed, s), ...extra });
  const own = look.self
    ? [
        // 自分の印：手首に紐で結んだ小さな札
        {
          socket: 'handL',
          path: strip(0, -2, -10, 44, 3.2, 3.2),
          material: m('string', '#c8463c', { noRim: true, mottle: 0, fibers: 0 }),
          z: 3,
        },
        {
          socket: 'handL',
          path: fromPoints(
            Array.from({ length: 24 }, (_, i) => {
              const a = (i / 24) * Math.PI * 2;
              return [-12 + Math.cos(a) * 17, 60 + Math.sin(a) * 21] as Pt;
            }),
          ),
          material: m('tag', '#f6ecd4', { rough: 3, rim: 1.6 }),
          rotation: 0.2,
          z: 3,
        },
      ]
    : [];
  return [...own, ...itemsOf(look, m)];
}

function itemsOf(
  look: Look,
  m: (s: string, fill?: string, extra?: Partial<WashiOptions>) => Material,
): ItemPart[] {
  const c = look.item.color;
  switch (look.item.kind) {
    case 'scarf':
      return [
        {
          socket: 'chest',
          path: fromPoints(
            Array.from({ length: 40 }, (_, i) => {
              const a = (i / 40) * Math.PI * 2;
              return [Math.cos(a) * 54, Math.sin(a) * 15 + (Math.sin(a) > 0 ? 4 : 0)] as Pt;
            }),
          ),
          material: m('scarf'),
          y: 2,
        },
        {
          socket: 'chest',
          path: strip(0, 0, 8, 54, 26, 20),
          material: m('scarfTail', darken(c, 0.06)),
          x: 26,
          y: 8,
          rotation: -0.15,
        },
      ];
    case 'bag':
      return [
        {
          socket: 'side',
          path: strip(-46, -60, 40, 12, 9, 9),
          material: m('strap', darken(c, 0.25)),
        },
        {
          socket: 'side',
          path: oval(28, 24, 48, 18, 28),
          material: m('bag'),
          z: 2,
        },
      ];
    case 'hat':
      return [
        {
          socket: 'hat',
          path: oval(108, 24, 0, -40, 48),
          material: m('brim', c, { rough: 6, rim: 5 }),
        },
        {
          socket: 'hat',
          path: blobUnion([{ cx: 0, cy: 0, rx: 58, ry: 44 }]),
          material: m('crown', lighten(c, 0.08), { rough: 5, rim: 4 }),
          y: -62,
        },
        {
          socket: 'hat',
          path: oval(58, 9, 0, 0, 30),
          material: m('band', '#c8463c'),
          y: -44,
        },
      ];
    case 'leaf':
      return [
        {
          socket: 'hat',
          path: fromPoints(
            Array.from({ length: 40 }, (_, i) => {
              const a = (i / 40) * Math.PI * 2;
              const r = 1 - 0.25 * Math.abs(Math.sin(a));
              return [Math.cos(a) * 70 * r, Math.sin(a) * 26 * r] as Pt;
            }),
          ),
          material: m('leaf'),
          y: -78,
          rotation: -0.25,
        },
        {
          socket: 'hat',
          path: strip(0, 0, 6, -30, 6, 4),
          material: m('stem', darken(c, 0.3)),
          x: 10,
          y: -96,
        },
      ];
    case 'beads': {
      // 貝の首飾り：小さな生成りの紙片を、首まわりに弧で並べる
      const beads: ItemPart[] = [];
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.15 + (0.7 * i) / 6);
        beads.push({
          socket: 'chest',
          path: oval(8.5, 7.5, 0, 0, 14),
          material: m(`bead${i}`, i % 2 ? c : darken(c, 0.12), { rough: 2, rim: 1.4 }),
          x: Math.cos(a) * 40,
          y: Math.sin(a) * 26 - 8,
        });
      }
      return beads;
    }
    case 'band':
      // はちまき：額に巻いた細い布と、横に垂れる端
      return [
        {
          socket: 'hat',
          path: fromPoints(
            Array.from({ length: 36 }, (_, i) => {
              const a = (i / 36) * Math.PI * 2;
              return [Math.cos(a) * 70, Math.sin(a) * 10 + Math.cos(a) * 2] as Pt;
            }),
          ),
          material: m('band', c, { rough: 3, rim: 2 }),
          y: -16,
        },
        {
          socket: 'hat',
          path: strip(0, 0, 14, 34, 12, 8),
          material: m('bandTail', darken(c, 0.08), { rough: 3, rim: 2 }),
          x: 62,
          y: -14,
          rotation: -0.5,
        },
      ];
    case 'none':
      return [];
  }
}

/** 待機動作（呼吸・揺れ・まばたき）。まばたきは閉じた目の部品に差し替える（短い弧） */
export function addIdle(rig: Rig, seed: number) {
  rig
    .addIdle(breathe({ bone: 'torso', amount: 0.022, period: 3200 + (seed % 900) }))
    .addIdle(sway({ bone: 'neck', amount: 2.4, period: 4400 + (seed % 1300) }))
    .addIdle(sway({ bone: 'torso', amount: 1.0, period: 6100 + (seed % 700) }))
    .addIdle(blink({ swap: { eyeL: 'eyeLc', eyeR: 'eyeRc' }, interval: 3600, duration: 250 }));
}

/**
 * キャラをコマごとに焼くか（既定 true）。
 * 人は 8 コマ/秒で姿勢を保つので、1 コマの間は同じ絵。10〜17 枚の紙を毎フレーム描く代わりに、
 * コマが変わったときだけ 1 枚の画像に焼いて、あとはその画像を置く（ステージの node.cache）。
 * 光を読む素材（夜）は焼くと止まるので、夜のキャラには使わない（paper を渡したときは焼かない）。
 */
let figureCache = true;
export function setFigureCache(on: boolean): void {
  figureCache = on;
}

export function createFigure(o: FigureOptions): Rig {
  const def = figureDef(o);
  const rig = new Rig(def, o.name ?? o.look.name);
  for (const it of itemParts(o.look, o.seed, o.paper)) {
    const s = rig.socket(it.socket);
    const n = s.add(new Shape(it.path, it.material, `item-${it.socket}`));
    n.set({ x: it.x ?? 0, y: it.y ?? 0, rotation: it.rotation ?? 0, z: it.z ?? 0 });
  }
  if (o.idle ?? true) addIdle(rig, o.seed);
  // コマ撮り：3 コマ打ち、1 コマごとに紙を置き直したような小さな揺れ
  rig.frameRate = 8;
  rig.boil = { angle: 0.9, offset: 1.1 };
  rig.interactive = true;
  if (figureCache && (o.cache ?? !o.paper)) {
    rig.cache = true;
    rig.cacheStepped = true;
  }
  return rig;
}
