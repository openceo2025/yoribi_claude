// 切り紙のキャラ。部品の組み合わせ（肌 × 髪の形と色 × 服の形と色 × 持ち物）から作る。
//
// 部品は 10 個：頭、髪、胴、腕×2、脚×2、目×2、鼻。持ち物 1 つと、閉じた目（差し替え用）は数えない。
// 顔は正面向き（紙人形の流儀）。見ている方向は、目と鼻（face の骨）を少し寄せて示す。
// 原点は両足のあいだの地面。基準の大きさで、身長は約 400、頭（髪を含む）はその 45〜50%。
//
// かわいさの決まり：
// - 頭は大きく、少し角のある八角形。髪が額を覆い、見えている顔は頭の下 5〜6 割。
// - 目は小さな六角の点。頭の上下の中心より下。左右の間は頭の幅の約 42%。
// - 鼻は目の間の少し下に、ごく小さく、肌より少し濃い色で。
// - 手足は短い先細りの帯。先は斜めに切り落とす。

import {
  blink,
  breathe,
  Group,
  hash,
  parseColor,
  formatColor,
  Rig,
  sway,
  type Material,
  type PaperPath,
  type Pose,
  type PoseSource,
  type RigDef,
  type PartDef,
  type PlayOptions,
  type LayerOptions,
} from '@yoribi/stage';
import { cut, ink, pts, snip } from './paper.ts';
import { PAPER } from './palette.ts';

/** 目の色（暗い肌の上でも見えるよう、墨より濃い焦げ茶） */
const EYE_INK = '#1f1410';

export type HairStyle = 'bob' | 'spiky' | 'bun' | 'wedge' | 'tuft' | 'cloud';
export type ClothesStyle = 'poncho' | 'tunic' | 'smock' | 'coat' | 'sweater' | 'cape';
export type ItemKind = 'satchel' | 'kerchief' | 'pack' | 'basket' | 'scarf' | 'staff' | 'none';

export const HAIR_STYLES: readonly HairStyle[] = ['bob', 'spiky', 'bun', 'wedge', 'tuft', 'cloud'];
export const CLOTHES_STYLES: readonly ClothesStyle[] = [
  'poncho',
  'tunic',
  'smock',
  'coat',
  'sweater',
  'cape',
];
export const ITEM_KINDS: readonly ItemKind[] = [
  'satchel',
  'kerchief',
  'pack',
  'basket',
  'scarf',
  'staff',
  'none',
];

/** 姿の組み合わせ。製品ではここがランダムに決まる。 */
export interface Look {
  skin: string;
  hair: HairStyle;
  hairColor: string;
  clothes: ClothesStyle;
  clothesColor: string;
  legColor: string;
  item: ItemKind;
  itemColor: string;
}

/** 部品の役（素材を選ぶため） */
export type PartRole = 'skin' | 'hair' | 'clothes' | 'limb' | 'leg' | 'feature' | 'nose' | 'item';

export type Paint = (role: PartRole, color: string) => Material;

/** 昼の塗り：色紙＋硬い影。目と鼻は影なし。 */
export const dayPaint: Paint = (role, color) =>
  role === 'feature' || role === 'nose' ? ink(color) : cut(color);

/** 持ち物と差し替え用の部品の名前（部品の数に数えない） */
export const EXTRA_PARTS = new Set(['item', 'eyeLc', 'eyeRc']);

// ---------------------------------------------------------------------------
// 骨（基準の大きさ。y は上が負）

const BONES: RigDef['bones'] = [
  { name: 'hip', x: 0, y: -68 },
  { name: 'torso', parent: 'hip', length: -122 },
  { name: 'neck', parent: 'torso', x: 0, y: -120, length: -90 },
  { name: 'face', parent: 'neck', x: 0, y: 0 },
  { name: 'eyeL', parent: 'face', x: -42, y: -68 },
  { name: 'eyeR', parent: 'face', x: 42, y: -68 },
  { name: 'armL', parent: 'torso', x: -56, y: -110, length: 96 },
  { name: 'armR', parent: 'torso', x: 56, y: -110, length: 96 },
  { name: 'legL', parent: 'hip', x: -22, y: -6, length: 70 },
  { name: 'legR', parent: 'hip', x: 22, y: -6, length: 70 },
];

/** 頭（首の骨の座標）。少し角のある八角形。顎の下は胴に少し重なる。 */
const HEAD = [
  -100, -40, -104, -120, -88, -164, -50, -186, 50, -186, 88, -164, 104, -120, 100, -40, 80, -8, 44,
  8, -44, 8, -80, -8,
];

/** 髪（首の骨の座標）。前髪の線は y ≈ -100（額を覆う）。 */
function hairShape(style: HairStyle): number[] {
  switch (style) {
    case 'bob':
      // おかっぱ：まっすぐ切りそろえた前髪と、顎の高さの横の髪
      return [
        -118, -14, -120, -140, -96, -186, -44, -204, 44, -204, 96, -186, 120, -140, 118, -14, 84,
        -26, 86, -98, 30, -103, -30, -103, -86, -98, -84, -26,
      ];
    case 'spiky':
      // ぎざぎざ：とがった房が上に立ち、前髪もぎざぎざ
      return [
        -104, -70, -112, -138, -138, -170, -88, -186, -88, -232, -40, -204, -4, -250, 30, -206, 80,
        -234, 86, -190, 136, -176, 110, -136, 104, -70, 90, -88, 70, -110, 50, -92, 26, -114, 2,
        -94, -22, -114, -46, -92, -70, -112, -90, -88,
      ];
    case 'bun':
      // お団子：頭にそったかぶりと、上の八角の団子。前髪は横に流す
      return [
        -106, -76, -110, -150, -76, -190, -36, -200, -48, -232, -30, -266, 0, -276, 30, -266, 48,
        -232, 36, -200, 76, -190, 110, -150, 106, -76, 86, -96, 30, -110, -20, -98, -64, -110, -92,
        -92,
      ];
    case 'wedge':
      // 斜めのくさび：左上から右の頬へ、斜めに大きく流した前髪
      return [
        -110, -90, -116, -150, -96, -196, -30, -222, 60, -212, 112, -176, 126, -120, 128, -20, 104,
        -48, 94, -62, 40, -82, -20, -106, -70, -126, -98, -142, -104, -110,
      ];
    case 'tuft':
      // 短い刈り上げと、横に跳ねた一房
      return [
        -102, -96, -108, -160, -66, -196, 4, -204, 44, -200, 96, -236, 82, -192, 108, -160, 102,
        -96, 70, -108, 34, -100, 0, -112, -36, -100, -72, -112,
      ];
    case 'cloud': {
      // もこもこ：角のある大きなふくらみが 9 つ
      const out: number[] = [];
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (1.0 + (i / n) * 1.0) - Math.PI * 0.02;
        const r = i % 2 === 0 ? 150 : 128;
        out.push(Math.cos(a) * r * 1.0, -110 + Math.sin(a) * r * 0.88);
      }
      // 横の髪は頬の外まで下り、前髪は 3 つの段
      out.push(
        132,
        -40,
        100,
        -26,
        92,
        -92,
        52,
        -110,
        18,
        -96,
        -18,
        -110,
        -54,
        -96,
        -92,
        -110,
        -100,
        -26,
        -132,
        -40,
      );
      return out;
    }
  }
}

/** 胴（胴の骨＝腰の座標。肩は y ≈ -122、裾は脚の付け根を隠す） */
function torsoShape(style: ClothesStyle): number[] {
  switch (style) {
    case 'poncho':
      return [-44, -128, 44, -128, 98, 8, 40, 20, 0, 34, -40, 20, -98, 8];
    case 'tunic':
      return [-50, -128, 50, -128, 60, -50, 74, 22, -74, 22, -60, -50];
    case 'smock':
      return [-54, -126, -16, -126, 0, -104, 16, -126, 54, -126, 80, 22, -80, 22];
    case 'coat':
      return [-50, -128, 50, -128, 74, 40, 10, 46, 0, 30, -10, 46, -74, 40];
    case 'sweater':
      return [-60, -126, 60, -126, 66, 6, 58, 24, -58, 24, -66, 6];
    case 'cape':
      return [-70, -120, 0, -132, 70, -120, 90, 18, 30, 28, -30, 28, -90, 18];
  }
}

/** 腕（肩の関節が原点、下向き）。先は斜めに切り落とす */
const ARM = [-15, -6, -8, -16, 8, -16, 15, -6, 12, 88, 4, 98, -12, 92];
/** 脚（股の関節が原点、下向き）。足先は前（+x）へ少し出して切る */
const LEG = [-17, -10, 17, -10, 15, 52, 26, 62, 24, 72, -15, 72];
/** 目：小さな六角の点 */
const EYE = [-7, -10, 7, -10, 9, 0, 7, 10, -7, 10, -9, 0];
/** 閉じた目：短い線 */
const EYE_CLOSED = [-11, -1, 11, -1, 9, 4, -9, 4];
/** 鼻：目の間の少し下の、ごく小さな菱形 */
const NOSE = [0, -55, 8, -49, 0, -43, -8, -49];

function itemPart(kind: ItemKind, color: string, paint: Paint, seed: number): PartDef | null {
  const s = (shape: number[], step = 22) => snip(pts(...shape), hash(seed, 'item'), { step });
  switch (kind) {
    case 'satchel':
      // 左の肩から右の腰へ斜めの紐と、腰の四角い鞄（ひとつの紙）
      return {
        name: 'item',
        bone: 'torso',
        z: 1,
        material: paint('item', color),
        path: s([-46, -124, -30, -128, 54, -26, 86, -30, 92, 22, 40, 26, 36, -18]),
      };
    case 'kerchief':
      return {
        name: 'item',
        bone: 'torso',
        z: 1,
        material: paint('item', color),
        path: s([-58, -128, 58, -128, 22, -84, 0, -60, -22, -84]),
      };
    case 'pack':
      // 背中の荷物：肩の上と横からのぞく
      return {
        name: 'item',
        bone: 'torso',
        z: -1,
        material: paint('item', color),
        path: s([-96, -146, -40, -168, 40, -168, 96, -146, 110, -40, 96, -6, -96, -6, -110, -40]),
      };
    case 'basket':
      return {
        name: 'item',
        bone: 'armL',
        z: 3,
        material: paint('item', color),
        path: snip({ kind: 'path', path: basketPath() }, hash(seed, 'item'), { step: 20 }),
      };
    case 'scarf':
      // 首に巻いて、片方の端を胸の前に垂らす
      return {
        name: 'item',
        bone: 'torso',
        z: 1,
        material: paint('item', color),
        path: s([
          -62, -134, 62, -134, 58, -104, 40, -100, 46, -20, 30, -28, 18, -22, 14, -100, -58, -104,
        ]),
      };
    case 'staff':
      return {
        name: 'item',
        bone: 'armL',
        z: 3,
        material: paint('item', color),
        x: -18,
        path: s([-8, 26, 8, 24, 9, 214, -9, 214], 40),
      };
    case 'none':
      return null;
  }
}

/** 手に提げる籠：台形と、取っ手（穴のあいた輪） */
function basketPath(): PaperPath {
  return {
    contours: [
      [-30, 70, -40, 98, -40, 104, 46, 104, 46, 98, 36, 70, 34, 40, 18, 30, -12, 30, -28, 40],
      [-18, 66, 26, 66, 24, 46, 14, 40, -8, 40, -16, 46],
    ],
  };
}

/** 色を少し濃くする（鼻） */
export function darker(color: string, k = 0.86): string {
  const [r, g, b, a] = parseColor(color);
  return formatColor([r * k, g * k * 0.97, b * k * 0.95, a]);
}

/** 姿からリグの定義を作る。seed は切り口の不揃いさの seed。 */
export function figureDef(look: Look, seed: number, paint: Paint = dayPaint): RigDef {
  const sn = (name: string, shape: number[], step = 30) =>
    snip(pts(...shape), hash(seed, name), { step });
  const parts: PartDef[] = [
    {
      name: 'legL',
      bone: 'legL',
      z: -2,
      path: sn('legL', flipX(LEG)),
      material: paint('leg', look.legColor),
    },
    {
      name: 'legR',
      bone: 'legR',
      z: -2,
      path: sn('legR', LEG),
      material: paint('leg', look.legColor),
    },
    {
      name: 'torso',
      bone: 'torso',
      z: 0,
      path: sn('torso', torsoShape(look.clothes), 36),
      material: paint('clothes', look.clothesColor),
    },
    {
      name: 'armL',
      bone: 'armL',
      z: 2,
      path: sn('armL', flipX(ARM), 26),
      material: paint('limb', darker(look.clothesColor, 0.84)),
    },
    {
      name: 'armR',
      bone: 'armR',
      z: 2,
      path: sn('armR', ARM, 26),
      material: paint('limb', darker(look.clothesColor, 0.84)),
    },
    {
      name: 'head',
      bone: 'neck',
      z: 3,
      path: sn('head', HEAD, 30),
      material: paint('skin', look.skin),
    },
    {
      name: 'hair',
      bone: 'neck',
      z: 4,
      path: sn('hair', hairShape(look.hair), 26),
      material: paint('hair', look.hairColor),
    },
    {
      name: 'eyeL',
      bone: 'eyeL',
      z: 5,
      path: snip(pts(...EYE), hash(seed, 'eyeL'), { jitter: 0.6 }),
      material: paint('feature', EYE_INK),
    },
    {
      name: 'eyeR',
      bone: 'eyeR',
      z: 5,
      path: snip(pts(...EYE), hash(seed, 'eyeR'), { jitter: 0.6 }),
      material: paint('feature', EYE_INK),
    },
    {
      name: 'nose',
      bone: 'face',
      z: 5,
      path: snip(pts(...NOSE), hash(seed, 'nose'), { jitter: 0.4 }),
      material: paint('nose', darker(look.skin, 0.8)),
    },
    {
      name: 'eyeLc',
      bone: 'eyeL',
      z: 5,
      visible: false,
      path: snip(pts(...EYE_CLOSED), hash(seed, 'eyeLc'), { jitter: 0.4 }),
      material: paint('feature', EYE_INK),
    },
    {
      name: 'eyeRc',
      bone: 'eyeR',
      z: 5,
      visible: false,
      path: snip(pts(...EYE_CLOSED), hash(seed, 'eyeRc'), { jitter: 0.4 }),
      material: paint('feature', EYE_INK),
    },
  ];
  const item = itemPart(look.item, look.itemColor, paint, seed);
  if (item) parts.push(item);
  return {
    bones: BONES,
    parts,
    sockets: [
      { name: 'handL', bone: 'armL', x: 0, y: 92, z: 3 },
      { name: 'handR', bone: 'armR', x: 0, y: 92, z: 3 },
    ],
  };
}

function flipX(points: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 2)
    out.push(-(points[i] as number), points[i + 1] as number);
  return out;
}

/** 部品の数（持ち物と差し替え用を除く）。 */
export function countParts(def: RigDef): number {
  return def.parts.filter((p) => !EXTRA_PARTS.has(p.name) && p.visible !== false).length;
}

// ---------------------------------------------------------------------------
// キャラ（リグ 1 つ。自分のキャラだけ、後ろに生成りの台紙のリグを重ねる）

export interface FigureOptions {
  name: string;
  seed: number;
  paint?: Paint;
  /** 自分のキャラ：紙の台紙（生成りの縁）をつける */
  self?: boolean;
  /** 台紙の色（既定は生成り） */
  backing?: string;
  idle?: boolean;
  /** 首の揺れの周期（ms。六人をそろえない） */
  swayPeriod?: number;
}

/** 台紙：形を太らせた生成りの紙（面取りした角）。 */
function backingPaint(color: string, width: number): Paint {
  const mat = cut(color);
  return () => ({
    pad: width + 14,
    draw(ctx, path, s) {
      const p = s.path2d(path);
      ctx.lineJoin = 'bevel';
      ctx.lineWidth = width * 2;
      const [lx, ly] = s.worldVectorToLocal(7, 9);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.strokeStyle = 'rgba(110, 42, 18, 0.30)';
      ctx.fillStyle = 'rgba(110, 42, 18, 0.30)';
      ctx.stroke(p);
      ctx.fill(p, 'evenodd');
      ctx.restore();
      ctx.strokeStyle = color;
      ctx.stroke(p);
      mat.draw(ctx, path, s);
    },
  });
}

export class Figure extends Group {
  readonly rig: Rig;
  readonly look: Look;
  private readonly rigs: Rig[] = [];

  constructor(look: Look, o: FigureOptions) {
    super(o.name);
    this.look = look;
    const paint = o.paint ?? dayPaint;
    const seed = o.seed;
    if (o.self) {
      const back = new Rig(
        figureDef(look, seed, backingPaint(o.backing ?? PAPER.cream, 13)),
        'backing',
      );
      back.seed = seed;
      back.z = -1;
      this.add(back);
      this.rigs.push(back);
    }
    this.rig = new Rig(figureDef(look, seed, paint), 'rig');
    this.rig.seed = seed;
    this.add(this.rig);
    this.rigs.push(this.rig);
    this.interactive = true;
    for (const r of this.rigs) {
      // 2 コマ打ち。揺れ（boil）は入れない
      r.frameRate = 12;
      if (o.idle ?? true) {
        r.addIdle(breathe({ bone: 'torso', amount: 0.022, period: 3000 + (seed % 7) * 160 }));
        r.addIdle(
          sway({ bone: 'neck', amount: 2.6, period: o.swayPeriod ?? 4200 + (seed % 5) * 300 }),
        );
        r.addIdle(
          blink({
            swap: { eyeL: 'eyeLc', eyeR: 'eyeRc' },
            interval: 3000 + (seed % 4) * 400,
            duration: 160,
          }),
        );
      }
    }
  }

  get facing(): 1 | -1 {
    return this.rig.facing;
  }
  set facing(f: 1 | -1) {
    for (const r of this.rigs) r.facing = f;
  }

  play(source: PoseSource | Pose, opts: PlayOptions = {}): this {
    for (const r of this.rigs) r.play(source, opts);
    return this;
  }

  setLayer(name: string, source: PoseSource | Pose | null, opts: LayerOptions = {}): this {
    for (const r of this.rigs) r.setLayer(name, source, opts);
    return this;
  }

  /** 手に持たせる（本体のリグのソケット） */
  hand(side: 'L' | 'R'): Group {
    return this.rig.socket(side === 'L' ? 'handL' : 'handR');
  }
}
