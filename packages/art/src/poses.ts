// ポーズの一覧。値は度（正は画面で時計回り）。骨の名前は figure.ts の BONES。
// 体は正面向きの紙人形。腕は肩から下がった帯で、angle で振る（左腕は正で外・上へ、右腕は負で外・上へ）。
// 表情は目の差し替え（閉じた目 eyeLc/eyeRc、笑った目 eyeLh/eyeRh）と、頭の傾き（neck）と、目鼻の寄せ（look）で出す。

import { poseFn, type Pose, type PoseSource } from '@yoribi/stage';

/** 座る：腰を落とし、脚を前へ投げ出す（正面から見ると、裾の下から短く出る） */
const SIT_LEGS = {
  legL: { angle: 74, sy: 0.92 },
  legR: { angle: -74, sy: 0.92 },
};
const SIT_ORDER = { legL: 1, legR: 1 };

function sitWith(p: Pose): Pose {
  return {
    root: { y: 40, ...(p.root ?? {}) },
    bones: { ...SIT_LEGS, torso: { sy: 0.88, sx: 1.06 }, ...(p.bones ?? {}) },
    order: { ...SIT_ORDER, ...(p.order ?? {}) },
    ...(p.show ? { show: p.show } : {}),
  };
}

export const POSES = {
  stand: {} as Pose,
  /** 重心を片足に、頭をかしげる */
  lean: (dir: 1 | -1, k = 1): Pose => ({
    root: { angle: 3.5 * dir * k },
    bones: {
      neck: -8 * dir * k,
      torso: -1.5 * dir * k,
      legL: dir > 0 ? 9 * k : -3 * k,
      legR: dir < 0 ? -9 * k : 3 * k,
      armL: (dir > 0 ? 10 : -2) * k,
      armR: (dir < 0 ? -10 : 2) * k,
      look: { x: -4 * dir * k },
    },
  }),
  sit: sitWith({ bones: { armL: -10, armR: 10 } }),
  /** 見上げて指さす（左腕を左上へ） */
  pointUpLeft: {
    root: { angle: 5 },
    bones: {
      armL: { angle: 130, sy: 1.4, x: -8, y: 4 },
      armR: -30,
      neck: -10,
      look: { x: -8, y: -9 },
      legR: -8,
      legL: 4,
    },
    order: { armL: 4 },
  } as Pose,
  /** 腹をおさえて座りこむ */
  hungry: sitWith({
    root: { y: 34, angle: 3 },
    bones: { armL: -44, armR: 44, neck: 10, look: { y: 6 }, torso: { sy: 0.92 } },
    show: { eyeL: false, eyeR: false, eyeLc: true, eyeRc: true },
  }),
  /** しゃがんで拾う（右下を見る） */
  pickUp: {
    root: { y: 18, angle: 8 },
    bones: {
      legL: { angle: 30, sy: 0.8 },
      legR: { angle: -34, sy: 0.8 },
      torso: 8,
      armR: -2,
      armL: 34,
      neck: 8,
      look: { x: 9, y: 8 },
    },
    order: SIT_ORDER,
  } as Pose,
  /** 手のひらの実を見る（右手を胸の前へ） */
  lookAtHand: {
    root: { angle: -3 },
    bones: {
      armR: 118,
      armL: 12,
      neck: 10,
      look: { x: 7, y: 7 },
      legL: 8,
      legR: 2,
    },
  } as Pose,
  /** うしろ向きに座る（海を見る） */
  sitBack: sitWith({
    bones: { armL: -18, armR: 18, neck: -4 },
    show: {
      face: false,
      eyeL: false,
      eyeR: false,
      nose: false,
      hair: false,
      hairBack: true,
    },
    order: { legL: -3, legR: -3 },
  }),
  /** 両手を上げて掲げる */
  raise: {
    root: { y: -6 },
    bones: {
      armL: { angle: 122, sy: 1.15 },
      armR: { angle: -122, sy: 1.15 },
      neck: -5,
      look: { y: -7 },
      legL: 6,
      legR: -6,
    },
    order: { armL: 4, armR: 4 },
    show: { eyeL: false, eyeR: false, eyeLh: true, eyeRh: true },
  } as Pose,
  /** 寒くて自分を抱く */
  cold: {
    bones: { armL: -46, armR: 46, neck: 8, look: { y: 5 }, torso: { sy: 0.97, sx: 0.98 } },
  } as Pose,
  coldSit: sitWith({
    bones: { armL: -48, armR: 48, neck: 9, look: { y: 5 } },
  }),
  /** 嬉しくて少し跳ねる（反応） */
  cheer: {
    root: { y: -10 },
    bones: { armL: 60, armR: -60, neck: -4 },
    show: { eyeL: false, eyeR: false, eyeLh: true, eyeRh: true },
  } as Pose,
  /** 一人ずつ違う立ち方（キャラ表と、とくに役のない場面に） */
  standAs: (i: number): Pose =>
    [
      // 片手を腰に、頭を右へかしげる
      {
        root: { angle: 3 },
        bones: { armL: 48, armR: -14, neck: -9, legL: 9, legR: -2, look: { x: -4 } },
      },
      // 両手を下に寄せ、頭を大きくかしげる
      {
        root: { angle: -3 },
        bones: { armL: -12, armR: 12, neck: 12, legR: -10, look: { x: 5, y: 3 } },
      },
      // 片手を少し上げて、こちらを見る
      { root: { angle: 2 }, bones: { armR: -72, armL: 16, neck: -6, legL: 8 } },
      // 腕を前で組むように寄せ、斜めを見る
      {
        root: { angle: -2 },
        bones: { armL: -34, armR: 34, neck: 5, legL: 6, legR: -6, look: { x: 8 } },
      },
      // 片足に重心、手を胸の前へ
      {
        root: { angle: -4 },
        bones: { armR: 100, armL: 20, neck: 9, legL: 10, look: { x: 6, y: 5 } },
      },
      // 遠くを見る（頭を上げ、横を見る）
      {
        root: { angle: 2.5 },
        bones: { armL: 8, armR: -30, neck: -11, legR: -9, look: { x: -9, y: -5 } },
      },
    ][i % 6] as Pose,
  /** 見る向き（目と鼻を寄せる） */
  look: (x: number, y = 0): Pose => ({ bones: { look: { x, y } } }),
};

/** 閉じた目（まばたきの差し替えと同じ部品） */
const CLOSED = { eyeL: false, eyeR: false, eyeLc: true, eyeRc: true };
/** 笑った目 */
const HAPPY = { eyeL: false, eyeR: false, eyeLh: true, eyeRh: true };

/** 増やしたポーズ（WP-04）。昼の演技、夜の焚火、漂着で使う */
export const MORE = {
  /** 手を振る（止め絵。動かすときは waveCycle） */
  wave: {
    root: { angle: -2 },
    bones: { armR: { angle: -150, sy: 1.1 }, armL: 14, neck: 7, legL: 6, look: { x: 3, y: -2 } },
    order: { armR: 4 },
    show: HAPPY,
  } as Pose,
  /** 横を指さす（右腕を水平に） */
  pointSide: {
    root: { angle: -3 },
    bones: { armR: { angle: -96, sy: 1.25 }, armL: 10, neck: 6, look: { x: 9, y: -2 }, legL: 7 },
    order: { armR: 4 },
  } as Pose,
  /** 写真を胸の前に持つ */
  hold: {
    bones: {
      armL: { angle: -64, sy: 0.9 },
      armR: { angle: 64, sy: 0.9 },
      neck: 6,
      look: { y: 6 },
      legL: 5,
      legR: -3,
    },
    order: { armL: 4, armR: 4 },
  } as Pose,
  /** 見上げる */
  lookUp: {
    root: { angle: 2, y: -2 },
    bones: { neck: -16, look: { y: -11, x: -2 }, armL: 6, armR: -6, legR: -6 },
  } as Pose,
  /** 薪をくべる（PLAN §7 D9）：前にかがみ、両手を前で下へ */
  feedFire: {
    root: { y: 16, angle: 9 },
    bones: {
      legL: { angle: 26, sy: 0.84 },
      legR: { angle: -30, sy: 0.84 },
      torso: 10,
      armL: { angle: -34, sy: 1.1 },
      armR: { angle: 18, sy: 1.1 },
      neck: 10,
      look: { x: 8, y: 9 },
    },
    order: { legL: 1, legR: 1, armL: 4, armR: 4 },
  } as Pose,
  /** ひとことを書く：座って、胸の前の紙片を見る */
  write: sitWith({
    bones: {
      armR: { angle: 104, sy: 0.9 },
      armL: { angle: -52, sy: 0.9 },
      neck: 12,
      look: { x: 3, y: 9 },
    },
    order: { armL: 4, armR: 4 },
  }),
  /** 膝をかかえて座る */
  hugKnees: sitWith({
    root: { y: 30 },
    bones: {
      legL: { angle: 34, sy: 0.72 },
      legR: { angle: -34, sy: 0.72 },
      armL: -40,
      armR: 40,
      neck: 6,
      look: { y: 4 },
    },
    order: { armL: 4, armR: 4 },
  }),
  /** うとうとする（座って、目を閉じ、頭を傾ける） */
  doze: sitWith({ bones: { armL: -14, armR: 14, neck: 17, look: { x: 3, y: 6 } }, show: CLOSED }),
  /** 浜に倒れている（漂着。体ごと横に倒し、目を閉じる） */
  lieDown: {
    root: { angle: -84, y: -16, x: 150 },
    bones: { armL: 30, armR: -60, neck: -10, legL: 8, legR: -8 },
    show: CLOSED,
  } as Pose,
  /** 起き上がる（座って、片手を砂につく。目を開けて上を見る） */
  getUp: sitWith({
    root: { angle: -8 },
    bones: { armL: { angle: 30, sy: 1.1 }, armR: -26, neck: -12, look: { x: -3, y: -8 } },
  }),
  /** 驚く（両手を少し上げ、体を引く） */
  surprised: {
    root: { y: -4, angle: -2 },
    bones: { armL: 74, armR: -74, neck: -8, look: { y: -6 }, legL: 8, legR: -8 },
  } as Pose,
  /** 二人で並んで座り、相手の方へ傾く（dir=1 で右へ） */
  leanSit: (dir: 1 | -1): Pose =>
    sitWith({
      root: { angle: 6 * dir },
      bones: { neck: 10 * dir, armL: -16, armR: 16, look: { x: 7 * dir, y: 3 } },
    }),
};

/** 正面向きの歩き（3 コマ打ち）：脚を交互に振り、体を上下に。周期 520ms */
export const walkCycle: PoseSource = poseFn((t) => {
  const ph = (t / 520) * Math.PI * 2;
  const s = Math.sin(ph);
  return {
    root: { y: -Math.abs(Math.cos(ph)) * 8, angle: s * 3 },
    bones: { legL: s * 20, legR: s * 20, armL: -s * 18, armR: -s * 18, neck: -s * 3 },
  } as Pose;
}, 520);

/** 手を振り続ける。周期 700ms */
export const waveCycle: PoseSource = poseFn((t) => {
  const s = Math.sin((t / 700) * Math.PI * 2);
  return {
    ...MORE.wave,
    bones: { ...MORE.wave.bones, armR: { angle: -150 + s * 22, sy: 1.1 } },
  } as Pose;
}, 700);

/** ポーズ表に並べる順（名前と、立ち姿か座り姿か） */
export const POSE_SHEET: readonly { key: string; label: string; pose: Pose }[] = [
  { key: 'stand', label: '立つ', pose: POSES.standAs(0) },
  { key: 'lean', label: 'かしげる', pose: POSES.lean(1) },
  { key: 'lookUp', label: '見上げる', pose: MORE.lookUp },
  { key: 'pointUpLeft', label: '指さす', pose: POSES.pointUpLeft },
  { key: 'pointSide', label: '横をさす', pose: MORE.pointSide },
  { key: 'wave', label: '手を振る', pose: MORE.wave },
  { key: 'hold', label: '持つ', pose: MORE.hold },
  { key: 'raise', label: '掲げる', pose: POSES.raise },
  { key: 'cheer', label: '喜ぶ', pose: POSES.cheer },
  { key: 'surprised', label: '驚く', pose: MORE.surprised },
  { key: 'lookAtHand', label: '手を見る', pose: POSES.lookAtHand },
  { key: 'pickUp', label: '拾う', pose: POSES.pickUp },
  { key: 'cold', label: '寒い', pose: POSES.cold },
  { key: 'feedFire', label: '薪をくべる', pose: MORE.feedFire },
  { key: 'sit', label: '座る', pose: POSES.sit },
  { key: 'hungry', label: '腹がへる', pose: POSES.hungry },
  { key: 'coldSit', label: '寒くて座る', pose: POSES.coldSit },
  { key: 'hugKnees', label: '膝をかかえる', pose: MORE.hugKnees },
  { key: 'write', label: '書く', pose: MORE.write },
  { key: 'doze', label: 'うとうと', pose: MORE.doze },
  { key: 'sitBack', label: '海を見る', pose: POSES.sitBack },
  { key: 'getUp', label: '起き上がる', pose: MORE.getUp },
  { key: 'lieDown', label: '倒れている', pose: MORE.lieDown },
  { key: 'leanSit', label: '寄りそう', pose: MORE.leanSit(1) },
];
