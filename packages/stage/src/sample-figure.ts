// 見本の人型。絵柄を決めないための、無個性な灰色の切り紙人形。
//
// 部品は 9 個：頭、胴、腕×2、脚×2、目×2、鼻。骨は 10 本（hip, torso, neck, eyeL, eyeR, armF, armB, legF, legB）。
// 右向きの横顔で定義する（facing = -1 で左向き）。原点は両足のあいだの地面。
// WP-03 はこれを写さず、同じ作り方で自分のリグを書く。

import { ease } from './anim.ts';
import { cutPaper, ellipse, polygon, roundRect, svg } from './cut.ts';
import { flat, type Material } from './material.ts';
import type { Pose } from './pose.ts';
import { poseClip, type PoseSource } from './pose.ts';
import { hash } from './random.ts';
import { blink, breathe, Rig, sway, type RigDef } from './rig.ts';

export type FigureRole = 'skin' | 'body' | 'limb' | 'leg' | 'feature';

export interface FigureColors {
  skin: string;
  body: string;
  limb: string;
  leg: string;
  feature: string;
}

export interface SampleFigureOptions {
  seed: number;
  colors?: Partial<FigureColors>;
  /** 役割と色から素材を作る。既定は flat（塗りだけ） */
  material?: (role: FigureRole, color: string) => Material;
  /** 紙切りの不揃いさ。既定 1.4 */
  jitter?: number;
  /** 待機動作（呼吸・まばたき・揺れ）を付けるか。既定 true */
  idle?: boolean;
  name?: string;
}

export const SAMPLE_GREY: FigureColors = {
  skin: '#c8c2b8',
  body: '#8a8782',
  limb: '#7a7772',
  leg: '#5e5b57',
  feature: '#2e2b28',
};

/** 骨の定義（数値は設計空間の単位、角度は度）。 */
export const SAMPLE_BONES: RigDef['bones'] = [
  { name: 'hip', x: 0, y: -118 },
  { name: 'torso', parent: 'hip', length: -116 },
  { name: 'neck', parent: 'torso', x: 4, y: -122, length: -60 },
  { name: 'eyeL', parent: 'neck', x: 18, y: -52 },
  { name: 'eyeR', parent: 'neck', x: 40, y: -54 },
  { name: 'armB', parent: 'torso', x: -6, y: -106, length: 96 },
  { name: 'armF', parent: 'torso', x: 10, y: -106, length: 96 },
  { name: 'legB', parent: 'hip', x: -12, y: -4, length: 118 },
  { name: 'legF', parent: 'hip', x: 10, y: -4, length: 118 },
];

const LEG =
  'M -15 0 A 15 15 0 0 1 15 0 L 14 102 Q 22 106 30 108 Q 37 111 35 118 L 34 122 L -15 122 Z';

export function createSampleFigure(o: SampleFigureOptions): Rig {
  const c = { ...SAMPLE_GREY, ...o.colors };
  const mat = o.material ?? ((_r: FigureRole, color: string) => flat({ fill: color }));
  const jitter = o.jitter ?? 1.4;
  const cut = (name: string, shape: Parameters<typeof cutPaper>[0], facets?: number) =>
    cutPaper(shape, {
      seed: hash(o.seed, name),
      jitter,
      ...(facets === undefined ? {} : { facets }),
    });

  const def: RigDef = {
    bones: SAMPLE_BONES,
    parts: [
      {
        name: 'armB',
        bone: 'armB',
        path: cut('armB', roundRect(26, 112, 13, 0, 43)),
        material: mat('limb', c.limb),
        z: -3,
      },
      {
        name: 'legB',
        bone: 'legB',
        path: cut('legB', svg(LEG)),
        material: mat('leg', c.leg),
        z: -2,
      },
      {
        name: 'legF',
        bone: 'legF',
        path: cut('legF', svg(LEG)),
        material: mat('leg', c.leg),
        z: -1,
      },
      {
        name: 'torso',
        bone: 'torso',
        path: cut('torso', roundRect(78, 140, 26, 0, -58)),
        material: mat('body', c.body),
        z: 0,
      },
      {
        name: 'head',
        bone: 'neck',
        path: cut('head', ellipse(46, 50, 8, -44), 20),
        material: mat('skin', c.skin),
        z: 2,
      },
      {
        name: 'eyeL',
        bone: 'eyeL',
        path: cut('eyeL', ellipse(5, 7), 7),
        material: mat('feature', c.feature),
        z: 3,
      },
      {
        name: 'eyeR',
        bone: 'eyeR',
        path: cut('eyeR', ellipse(5.5, 7.5), 7),
        material: mat('feature', c.feature),
        z: 3,
      },
      {
        name: 'nose',
        bone: 'neck',
        path: cut('nose', polygon([48, -44, 64, -32, 48, -27])),
        material: mat('skin', c.skin),
        z: 3,
      },
      {
        name: 'armF',
        bone: 'armF',
        path: cut('armF', roundRect(26, 112, 13, 0, 43)),
        material: mat('limb', c.limb),
        z: 4,
      },
    ],
    sockets: [{ name: 'handF', bone: 'armF', x: 0, y: 92, z: 5 }],
  };
  const rig = new Rig(def, o.name ?? 'figure');
  rig.interactive = true;
  if (o.idle ?? true) {
    rig.addIdle(breathe({ bone: 'torso' }));
    rig.addIdle(sway({ bone: 'torso', amount: 1.0, period: 5200 }));
    rig.addIdle(sway({ bone: 'neck', amount: 2.0, period: 4100 }));
    rig.addIdle(blink({ bones: ['eyeL', 'eyeR'] }));
  }
  return rig;
}

// ---------------------------------------------------------------------------
// 見本のポーズ（角度は度。正は画面で時計回り。右向きで、前＝右）

const stand: Pose = {
  bones: { armF: -6, armB: 6, legF: -2, legB: 2 },
};

const sit: Pose = {
  root: { y: 78 },
  bones: { torso: -6, neck: 6, armF: -38, armB: -26, legF: -86, legB: -80 },
};

/** 片手を上げる。腕の骨だけを書いた「重ねる用」のポーズ。 */
const raiseHand: Pose = {
  bones: { armF: { angle: -125 } },
};

/** 腕を後ろに回す（重ね順の入れ替えの見本：前の腕が胴の後ろへ）。 */
const handsBehind: Pose = {
  bones: { armF: 24, armB: 30 },
  order: { armF: -4, handF: -4 },
};

const contactA: Pose = {
  root: { y: 4 },
  bones: { torso: 3, neck: -2, legF: -26, legB: 24, armF: 22, armB: -22 },
};
const contactB: Pose = {
  root: { y: 4 },
  bones: { torso: 3, neck: -2, legF: 24, legB: -26, armF: -22, armB: 22 },
};
const passing: Pose = {
  root: { y: -4 },
  bones: { torso: 3, neck: -1, legF: 0, legB: 0, armF: 0, armB: 0 },
};

/** 歩きの 1 周期（1000ms）。接地 → 通過 → 反対の接地 → 通過 → 戻る。 */
const walk: PoseSource = poseClip(
  [
    { t: 0, pose: contactA, ease: ease.inOutSine },
    { t: 250, pose: passing, ease: ease.inOutSine },
    { t: 500, pose: contactB, ease: ease.inOutSine },
    { t: 750, pose: passing, ease: ease.inOutSine },
    { t: 1000, pose: contactA },
  ],
  { loop: true },
);

export const samplePoses = { stand, sit, raiseHand, handsBehind, walk } as const;

/** 6 体の色違い（灰色がかった、ほぼ無彩色）。 */
export const SAMPLE_PALETTES: readonly Partial<FigureColors>[] = [
  { body: '#8a8782', limb: '#7a7772', skin: '#cbc5bb' },
  { body: '#7d878a', limb: '#6e777a', skin: '#c3bfb6' },
  { body: '#8b8290', limb: '#7a7280', skin: '#c9c1b9' },
  { body: '#868a7a', limb: '#767a6b', skin: '#bfb8ac' },
  { body: '#91867c', limb: '#80766d', skin: '#d0c8bc' },
  { body: '#7b8190', limb: '#6c7180', skin: '#b9b2a8' },
];
