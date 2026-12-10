// ポーズ（度。正は画面で時計回り。左腕は +で外へ、右腕は −で外へ開く）。
//
// 顔は正面。見ている方向は face の骨（目と鼻）のずれで示す。
// 動きの決まり：2 コマ打ち（12fps）。姿の移り変わりは ease.outBack（少し行き過ぎて戻る）。

import { ease, poseClip, type Pose, type PoseSource } from '@yoribi/stage';

/** きびきび、少し行き過ぎて戻る移り変わり */
export const SNAP = ease.outBack(2.2);

export interface StandVariant {
  /** 頭のかしげ（度） */
  tilt?: number;
  /** 体のひねり・傾き（度） */
  lean?: number;
  /** 重心を片足へ（根の横のずれ） */
  shift?: number;
  armL?: number;
  armR?: number;
  /** 見ている方向（目と鼻のずれ） */
  lookX?: number;
  lookY?: number;
}

/** まっすぐ立たせない立ち姿。六人とも違う値で作る。 */
export function stand(v: StandVariant = {}): Pose {
  const shift = v.shift ?? 0;
  return {
    root: { x: shift, angle: (v.lean ?? 0) * 0.3 },
    bones: {
      torso: v.lean ?? 0,
      neck: v.tilt ?? 0,
      face: { x: v.lookX ?? 0, y: v.lookY ?? 0 },
      armL: v.armL ?? 9,
      armR: v.armR ?? -9,
      // 重心を寄せた側の脚はまっすぐ、反対の脚は少し外へ
      legL: shift < 0 ? 2 : 10,
      legR: shift > 0 ? -2 : -10,
    },
  };
}

/** 地面に座る（脚を前に投げ出す。正面から見ると外へ開く） */
export function sit(v: StandVariant = {}): Pose {
  return {
    root: { y: 52, angle: (v.lean ?? 0) * 0.3 },
    bones: {
      torso: v.lean ?? 0,
      neck: v.tilt ?? 0,
      face: { x: v.lookX ?? 0, y: v.lookY ?? 0 },
      armL: v.armL ?? 22,
      armR: v.armR ?? -22,
      legL: 78,
      legR: -78,
    },
    // 投げ出した脚は胴の前に出す（短い脚が裾の下から見える）
    order: { legL: 1, legR: 1 },
  };
}

export const poses = {
  /** 椰子を見上げて指さす（右手を上へ） */
  point: {
    root: { x: -4 },
    bones: {
      torso: -4,
      neck: -7,
      face: { x: 10, y: -12 },
      armL: 14,
      armR: -158,
      legL: 4,
      legR: -12,
    },
  } satisfies Pose,
  /** 腹をおさえて座りこむ */
  belly: sit({ tilt: 9, lean: 4, armL: -52, armR: 50, lookY: 8, lookX: -4 }),
  /** 両手で掲げる */
  raise: {
    root: { y: -6 },
    bones: {
      torso: -2,
      neck: -5,
      face: { x: 4, y: -12 },
      armL: 152,
      armR: -150,
      legL: 6,
      legR: -6,
    },
  } satisfies Pose,
  /** 波打ち際でかがんで拾う */
  pick: {
    root: { y: 26, x: 6, angle: 4 },
    bones: {
      torso: 16,
      neck: 10,
      face: { x: 12, y: 10 },
      armL: 30,
      armR: -24,
      legL: 34,
      legR: -38,
    },
  } satisfies Pose,
  /** 手のひらの小さな実を見る（右手を前へ） */
  palm: {
    root: { x: 3 },
    bones: {
      torso: 3,
      neck: 10,
      face: { x: 13, y: 10 },
      armL: 12,
      armR: -86,
      legL: 3,
      legR: -12,
    },
  } satisfies Pose,
  /** 少し離れて座り、海を見る */
  seaward: sit({ tilt: -6, lean: -3, armL: -28, armR: 26, lookX: -14, lookY: -10 }),
  /** 冷えて、腕を抱いて縮こまる（立ち） */
  shiverStand: {
    root: { y: 4 },
    bones: {
      torso: { angle: 0, sy: 0.95 },
      neck: { angle: 4, y: 6 },
      face: { y: 6 },
      armL: -58,
      armR: 56,
      legL: 4,
      legR: -4,
    },
  } satisfies Pose,
  /** 冷えて、膝を抱いて座る */
  shiverSit: sit({ tilt: -4, armL: -62, armR: 60, lookY: 6 }),
  /** 火を見て座る（夜） */
  fireSit: sit({ armL: -30, armR: 30, lookY: 2 }),
  /** 手を挙げて少し喜ぶ（まわりの反応） */
  cheer: {
    bones: { armL: 120, armR: -26, neck: -6, face: { y: -8 } },
  } satisfies Pose,
} as const;

/** 小さく跳ねる（まわりの反応）。重ねる層として使う */
export const hop: PoseSource = poseClip([
  { t: 0, pose: { root: { y: 0 } }, ease: ease.outQuad },
  { t: 170, pose: { root: { y: -26 } }, ease: ease.inQuad },
  { t: 340, pose: { root: { y: 0 } }, ease: ease.outQuad },
  { t: 420, pose: { root: { y: 3 } } },
  { t: 500, pose: { root: { y: 0 } } },
]);

/** 正面向きの紙人形の歩き（体ごと上下し、脚と腕が小さく振れる）。1 周 600ms */
export const walk: PoseSource = poseClip(
  [
    { t: 0, pose: walkKey(1), ease: ease.inOutSine },
    { t: 150, pose: walkKey(0), ease: ease.inOutSine },
    { t: 300, pose: walkKey(-1), ease: ease.inOutSine },
    { t: 450, pose: walkKey(0), ease: ease.inOutSine },
    { t: 600, pose: walkKey(1) },
  ],
  { loop: true },
);

function walkKey(s: number): Pose {
  return {
    root: { y: s === 0 ? -14 : 0, angle: s * 3 },
    bones: {
      legL: 10 + s * 22,
      legR: -10 + s * 22,
      armL: 12 - s * 22,
      armR: -12 - s * 22,
      neck: -s * 3,
    },
  };
}
