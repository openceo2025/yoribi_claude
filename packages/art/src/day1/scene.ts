// 昼の一日（WP-05）の絵と操作。
//
// 4 ページ：B01 まぶたを開ける（朝）→ B02 手に握っていたもの（昼）→ B03 浜の漂着物（夕）→「今日はここまで」（日暮れ）。
// - 背景は浜（places.ts の beach）を使い、構図（枠の位置・六人の立ち位置・構図の演技）をビートごとに変える。
// - 残る層は day.ts の persistent（空・朝焼け・太陽・遠い島・海）に、day1 から夕方の色の紙（dusk）を重ねる。
// - 空の枠を触ると、写真を選んでひとこと（任意・40 字まで）を添えて置ける。置いた写真は
//   切られる → 枠へ飛ぶ → 掲げる → まわりが反応、と動き、必要人数で「足りた」の絵になる。
// - 足りない間は Pager.canAdvance が false（進めない）。足りたら下から次のページがのぞく。
// - 「今日はここまで」で日が暮れ、夜へ進む（onNight）。

import {
  Group,
  hash,
  loadFontFor,
  Pager,
  Plane,
  Shape,
  TextBlock,
  flat,
  type Interpolatable,
  type Pose,
  type Rig,
  type Stage,
  type TextStyle,
} from '@yoribi/stage';
import { PERSIST, PLACE, persistent, rect, groundPlane } from '../day.ts';
import { createFigure } from '../figure.ts';
import type { Look } from '../figure.ts';
import { DAY, WASHI, mix } from '../palette.ts';
import { placePlanes } from '../places.ts';
import { tornPhoto } from '../photo.ts';
import { MORE, POSES } from '../poses.ts';
import { band, emptySlot, pin, roundish, shape, tag } from '../props.ts';
import { lumpy, smoothClosed } from '../shapes.ts';
import { FONT, STYLE } from '../text.ts';
import {
  DAY1_BEAT_IDS,
  MAX_CAPTION,
  Today,
  captionLength,
  type Day1BeatId,
  type Day1Post,
} from './state.ts';
import { DAY1_LABELS, day1BeatText, day1Texts } from './texts.ts';

export interface Day1Seat {
  readonly id: string;
  readonly name: string;
  readonly look: Look;
  readonly publicRegion?: string;
}

export interface Day1Options {
  readonly seed?: number;
  /** 六席（look.self は selfId から設定し直す） */
  readonly seats: readonly Day1Seat[];
  readonly selfId: string;
  /** 写真（添字は Today の post.photo。最低 1 枚） */
  readonly photos: readonly CanvasImageSource[];
  /** 既存の今日の状態（省略時は新しく作る） */
  readonly today?: Today;
  /**
   * 仲間の自動投稿（六席シミュレータ）。開発用。
   * シミュレータ本体（sim.ts）は本番ビルドに含めないため、外から渡す（lab/day1.tsx は DEV のときだけ作る）。
   */
  readonly sim?: SimLike | null;
  /** 「今日はここまで」に着いたとき（1 回だけ） */
  readonly onNight?: () => void;
  /** 写真選択の紙が開閉・内容が変わったとき（DOM のひとこと入力のため） */
  readonly onUi?: (ui: Day1Ui) => void;
}

/** 仲間の自動投稿の口（sim.ts の Simulator がこれを満たす） */
export interface SimLike {
  tick(t: number, today: Today): void;
  readonly posts: number;
}

export interface Day1Ui {
  readonly open: boolean;
  readonly caption: string;
  readonly count: number;
  readonly max: number;
  /** ひとこと入力欄の位置（canvas 内の設計空間） */
  readonly captionRect: { x: number; y: number; w: number; h: number } | null;
}

// ---------------------------------------------------------------------------
// 文字の型

const CAPTION_STYLE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 32,
  lineHeight: 1.28,
  color: WASHI.ink,
  align: 'center',
  stroke: 0.9,
};

const END_STYLE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 68,
  lineHeight: 1.3,
  color: '#8a3f26',
  align: 'center',
  stroke: 1.8,
};

const PICKER_TITLE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 48,
  lineHeight: 1.3,
  color: WASHI.ink,
  align: 'center',
  stroke: 1.5,
};

const PICKER_NOTE: TextStyle = {
  family: FONT,
  weight: 600,
  size: 34,
  lineHeight: 1.3,
  color: '#6e5a4c',
  align: 'center',
  stroke: 0.8,
};

/** 昼の一日で使う文字のフォントを読み込む */
export function day1FontReady(extra: readonly string[] = []): Promise<unknown> {
  const texts = [...day1Texts(), ...extra];
  const styles = [...Object.values(STYLE), CAPTION_STYLE, END_STYLE, PICKER_TITLE, PICKER_NOTE];
  return Promise.all(styles.flatMap((s) => texts.map((t) => loadFontFor(s, t))));
}

// ---------------------------------------------------------------------------
// 構図（ビートごとに六人の立ち位置・演技・枠の位置を変える）

interface SlotPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  /** 添え文の紙の幅（省略時は w + 40） */
  capW?: number;
}

interface FigurePlacement {
  x: number;
  y: number;
  s: number;
  /** 待っている間の演技 */
  rest: Pose;
  /** 足りたときの反応 */
  react: Pose;
}

interface BeatLayout {
  band: { x: number; y: number; rot: number };
  tag: { x: number; y: number; rot: number };
  slots: SlotPlacement[];
  /** 必要人数を超えた後置きの小さな写真を留める所（最大 5 枚） */
  overflow: { x: number; y: number; w: number; h: number; rot: number }[];
  figures: FigurePlacement[];
}

const BEAT_LAYOUTS: Record<Day1BeatId, BeatLayout> = {
  // 朝：広い浜。波打ち際に 2 人（海を見て待つ）、浜に散らばって目を覚ます。枠は砂に 3 枚並ぶ
  B01: {
    band: { x: 540, y: 240, rot: -0.02 },
    tag: { x: 330, y: 570, rot: -0.03 },
    slots: [
      { x: 330, y: 830, w: 262, h: 300, rot: -0.055 },
      { x: 640, y: 815, w: 262, h: 300, rot: 0.04 },
      { x: 935, y: 835, w: 262, h: 300, rot: -0.03 },
    ],
    overflow: [
      { x: 700, y: 560, w: 120, h: 90, rot: 0.05 },
      { x: 850, y: 565, w: 120, h: 90, rot: -0.04 },
      { x: 985, y: 565, w: 120, h: 90, rot: 0.03 },
    ],
    figures: [
      { x: 130, y: 1570, s: 1.06, rest: POSES.sitBack, react: POSES.cheer },
      { x: 400, y: 1550, s: 1.02, rest: POSES.pointUpLeft, react: POSES.raise },
      { x: 700, y: 1570, s: 1.08, rest: MORE.lookUp, react: MORE.wave },
      { x: 200, y: 2020, s: 1.62, rest: MORE.getUp, react: POSES.raise },
      { x: 540, y: 2050, s: 1.68, rest: MORE.lieDown, react: POSES.cheer },
      { x: 890, y: 2020, s: 1.6, rest: POSES.sitBack, react: POSES.cheer },
    ],
  },
  // 昼：日が高い。浜の中央に大きな枠がひとつ。六人が輪のように寄って、手の中やポケットを見る
  B02: {
    band: { x: 540, y: 200, rot: 0.015 },
    tag: { x: 285, y: 650, rot: -0.025 },
    slots: [{ x: 770, y: 745, w: 320, h: 390, rot: 0.03, capW: 390 }],
    overflow: [
      { x: 170, y: 880, w: 130, h: 98, rot: -0.05 },
      { x: 340, y: 900, w: 130, h: 98, rot: 0.04 },
      { x: 170, y: 1040, w: 130, h: 98, rot: 0.03 },
      { x: 340, y: 1050, w: 130, h: 98, rot: -0.04 },
      { x: 255, y: 1170, w: 130, h: 98, rot: 0.05 },
    ],
    figures: [
      { x: 150, y: 1580, s: 1.05, rest: POSES.sitBack, react: POSES.cheer },
      { x: 420, y: 1560, s: 1.02, rest: MORE.lookUp, react: POSES.raise },
      { x: 720, y: 1580, s: 1.08, rest: MORE.pointSide, react: MORE.wave },
      { x: 200, y: 2020, s: 1.62, rest: MORE.hold, react: POSES.raise },
      { x: 540, y: 2050, s: 1.68, rest: POSES.lookAtHand, react: POSES.cheer },
      { x: 890, y: 2020, s: 1.6, rest: MORE.surprised, react: POSES.raise },
    ],
  },
  // 夕：浜の線に沿って斜めに流れ着いたもの。枠は斜めに 3 枚、六人は砂を探す者と海を見る者
  B03: {
    band: { x: 540, y: 205, rot: -0.015 },
    tag: { x: 540, y: 485, rot: 0.02 },
    slots: [
      { x: 250, y: 770, w: 236, h: 276, rot: -0.075, capW: 360 },
      { x: 565, y: 870, w: 236, h: 276, rot: 0.045, capW: 360 },
      { x: 880, y: 970, w: 236, h: 276, rot: -0.03, capW: 360 },
    ],
    overflow: [
      { x: 945, y: 470, w: 120, h: 90, rot: 0.04 },
      { x: 110, y: 480, w: 120, h: 90, rot: -0.05 },
      { x: 945, y: 600, w: 120, h: 90, rot: -0.03 },
    ],
    figures: [
      { x: 140, y: 1580, s: 1.06, rest: POSES.sitBack, react: POSES.cheer },
      { x: 410, y: 1560, s: 1.02, rest: POSES.pickUp, react: POSES.raise },
      { x: 710, y: 1580, s: 1.08, rest: MORE.surprised, react: MORE.wave },
      { x: 200, y: 2020, s: 1.6, rest: MORE.pointSide, react: POSES.raise },
      { x: 540, y: 2050, s: 1.68, rest: POSES.lookAtHand, react: POSES.cheer },
      { x: 890, y: 2020, s: 1.6, rest: MORE.hold, react: POSES.raise },
    ],
  },
};

/** 各ページの残る層の値（day.ts の PERSIST に「夕」と「日暮れ」を足したもの） */
const DAY1_PERSIST = PERSIST as Record<string, Interpolatable>[];

// ---------------------------------------------------------------------------
// 部品

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function easeOutCubic(u: number): number {
  return 1 - Math.pow(1 - u, 3);
}

/** 夕方の砂の色（0..1） */
function sandFor(evening: number): string {
  return evening <= 0 ? DAY.sand : mix(DAY.sand, '#e2996a', evening);
}

/** 浜の層（中景・波・葉・地面・最前景）。evening>0 で砂を夕方の色にし、砂に暖色の掛け紙を足す */
function beachBase(pre: string, seed: number, evening: number): Plane[] {
  const planes = placePlanes('beach', seed, pre);
  if (evening > 0) {
    const gi = planes.findIndex((p) => p.name === `${pre}:ground`);
    if (gi >= 0) planes[gi] = groundPlane(`${pre}:ground`, seed + 90, 1700, sandFor(evening));
    // 砂の所だけに掛ける暖色の紙（空と海は残る層の夕方の紙が染める）
    const wash = new Plane(`${pre}:wash`, { depth: 0.375 });
    wash.cache = true;
    wash.blend = 'multiply';
    wash.opacity = 0.4 + 0.25 * evening;
    wash.add(
      shape(
        smoothClosed(
          [
            [-200, 1060],
            [140, 1020],
            [430, 1090],
            [760, 1050],
            [1280, 1130],
            [1280, 2520],
            [-200, 2520],
          ],
          8,
        ),
        {
          fill: '#eda07a',
          rough: 13,
          noRim: true,
          mottle: 0.25,
          fibers: 0.1,
          seed: hash(seed, `${pre}wash`),
        },
        'wash',
      ),
    );
    planes.push(wash);
  }
  return planes;
}

/** 夕方の空の紙と、海に掛ける色の紙（残る層）。dusk.sky / dusk.sea で不透明度が移る */
function duskPlane(pager: Pager, seed: number): void {
  // 空：日の入りの和紙。太陽（0.05）・遠い島（0.1）・海（0.15）より奥に敷く
  const sky = new Plane('dusk-sky', { depth: 0.03, persist: 'dusk' });
  sky.cache = true;
  sky.add(
    shape(
      rect(-160, -360, 1240, 1280),
      {
        fill: '#e9a67f',
        rough: 14,
        noRim: true,
        mottle: 0.35,
        fibers: 0.12,
        seed: seed + 97,
      },
      'dusk-sky-paper',
    ),
  );
  sky.add(
    shape(
      smoothClosed(
        [
          [-200, 470],
          [200, 430],
          [520, 470],
          [860, 420],
          [1300, 450],
          [1300, 820],
          [-200, 820],
        ],
        8,
      ),
      {
        fill: '#f6c68e',
        rough: 12,
        noRim: true,
        mottle: 0.3,
        fibers: 0.1,
        seed: seed + 98,
      },
      'dusk-horizon',
    ),
  );
  pager.addPersistent(sky, (p, v) => {
    p.opacity = (v as unknown as { sky?: number }).sky ?? 0;
  });
  // 海：紫がかった夕方の色を multiply で重ねる
  const sea = new Plane('dusk-sea', { depth: 0.17, persist: 'dusk' });
  sea.cache = true;
  sea.blend = 'multiply';
  sea.add(
    shape(
      rect(-160, 730, 1240, 2420),
      {
        fill: '#b489a6',
        rough: 12,
        noRim: true,
        mottle: 0.2,
        fibers: 0.05,
        seed: seed + 96,
      },
      'dusk-sea-paper',
    ),
  );
  pager.addPersistent(sea, (p, v) => {
    p.opacity = (v as unknown as { sea?: number }).sea ?? 0;
  });
}

interface SlotView {
  readonly slot: SlotPlacement;
  readonly empty: Group;
  readonly photo: ReturnType<typeof tornPhoto>;
  readonly nameGroup: Group;
  readonly namePaper: ReturnType<typeof shape>;
  readonly nameText: TextBlock;
  readonly captionGroup: Group;
  readonly captionPaper: ReturnType<typeof shape>;
  readonly captionText: TextBlock;
  key: string;
}

function makeSlotView(
  slot: SlotPlacement,
  seed: number,
  photos: readonly CanvasImageSource[],
  pre: string,
): SlotView {
  const empty = emptySlot(seed, slot.w, slot.h);
  empty.set({ x: slot.x, y: slot.y, rotation: slot.rot });
  const photo = tornPhoto(photos[0] as CanvasImageSource, slot.w, slot.h, seed + 5, `${pre}-photo`);
  photo.set({ x: slot.x, y: slot.y, rotation: slot.rot });
  photo.visible = false;

  const nameText = new TextBlock('', STYLE.name, { anchorX: 0.5, anchorY: 0.5, name: 'name-text' });
  const namePaper = shape(
    lumpy(70, 30, seed + 9, 0.04),
    { fill: WASHI.kinari, rough: 5, rim: 3.5, seed: seed + 9 },
    'name-paper',
  );
  const nameGroup = new Group('name-tag');
  nameGroup.add(namePaper);
  nameGroup.add(nameText);
  nameGroup.visible = false;
  nameGroup.set({
    x: slot.x,
    y: slot.y + slot.h / 2 + 22,
    rotation: slot.rot,
  });

  const capW = slot.capW ?? slot.w + 24;
  const captionPaper = shape(
    roundish(capW, 68, seed + 11),
    { fill: '#f7efde', rough: 6, rim: 4.5, seed: seed + 11, mottle: 0.4 },
    'caption-paper',
  );
  const captionText = new TextBlock('', CAPTION_STYLE, {
    anchorX: 0.5,
    anchorY: 0,
    width: capW - 40,
    name: 'caption-text',
  });
  const captionGroup = new Group('caption');
  captionGroup.add(captionPaper);
  captionGroup.add(captionText);
  captionGroup.visible = false;
  return {
    slot,
    empty,
    photo,
    nameGroup,
    namePaper,
    nameText,
    captionGroup,
    captionPaper,
    captionText,
    key: '',
  };
}

function approxCaptionHeight(text: string, capW: number): number {
  // 禁則で折り返しが増えるぶんを多めに見て、1 字 38 単位で数える
  const cap = Math.max(1, Math.floor((capW - 40) / 38));
  const lines = Math.max(1, Math.ceil(captionLength(text) / cap));
  return lines * 41 + 26;
}

/**
 * マウント時点で Today にあった投稿と、既に充足していたビートの記録。
 * G2 は火の間で Day1Stage を破棄し、同じ Today で作り直す。新しい Stage の時計は 0 から
 * 始まるので、マウント前から置き終わっている投稿は「置く演出が済んだ」状態で描く。
 */
interface Day1Settled {
  /** マウント時点の投稿オブジェクト → そのときの at */
  readonly postAt: WeakMap<Day1Post, number>;
  /** マウント時点で既に充足していたビート */
  readonly satisfied: Set<Day1BeatId>;
}

/** 置く演出が終わった直後と同じ経過時刻（settled な投稿・小型の枠に使う） */
const SETTLED_ELAPSED = 1e9;
/** 済んだ演技の層を当てる時刻（十分過去の有限値。Infinity/NaN を避ける） */
const SETTLED_AT = -1e6;

function recordSettled(today: Today): Day1Settled {
  const postAt = new WeakMap<Day1Post, number>();
  const satisfied = new Set<Day1BeatId>();
  for (const id of DAY1_BEAT_IDS) {
    if (today.satisfiedAt(id) !== null) satisfied.add(id);
    for (const post of today.posts(id)) postAt.set(post, post.at);
  }
  return { postAt, satisfied };
}

/** このマウントより前から置き終わっている投稿か（同じ席の置き直しで at が変わったら演出し直す） */
function isSettledPost(settled: Day1Settled, post: Day1Post): boolean {
  const at = settled.postAt.get(post);
  return at !== undefined && at === post.at;
}

/** 枠に置かれた写真・名札・添え文を状態に合わせて更新する */
function syncSlot(
  view: SlotView,
  post: Day1Post | undefined,
  seatName: string,
  photos: readonly CanvasImageSource[],
  seed: number,
  t: number,
  poster: { x: number; y: number; s: number } | undefined,
  settled: Day1Settled,
): void {
  const slot = view.slot;
  if (!post) {
    view.empty.visible = true;
    view.photo.visible = false;
    view.nameGroup.visible = false;
    view.captionGroup.visible = false;
    view.key = '';
    return;
  }
  const key = `${post.seatId}|${post.photo}|${post.caption}`;
  if (key !== view.key) {
    view.key = key;
    view.photo.image = photos[post.photo] ?? photos[0] ?? null;
    view.nameText.text = seatName;
    const m = view.nameText.measure();
    view.namePaper.path = lumpy(Math.max(52, m.boxWidth / 2 + 26), 30, seed + 9, 0.04);
    if (post.caption) {
      const capW = slot.capW ?? slot.w + 24;
      const h = approxCaptionHeight(post.caption, capW);
      view.captionPaper.path = roundish(capW, h, seed + 11);
      view.captionText.width = capW - 40;
      view.captionText.text = post.caption;
      view.captionText.set({ x: 0, y: -h / 2 + 13 });
      view.captionGroup.set({
        x: slot.x,
        y: slot.y + slot.h / 2 + 46 + h / 2,
        rotation: slot.rot * 0.6,
      });
      view.captionGroup.visible = true;
    } else {
      view.captionGroup.visible = false;
    }
  }
  const e = isSettledPost(settled, post) ? SETTLED_ELAPSED : t - post.at;
  const cutStart = PLACE.cutStart;
  const cutEnd = PLACE.cutEnd;
  const flyEnd = PLACE.flyEnd;
  if (e < cutStart) {
    view.empty.visible = true;
    view.photo.visible = false;
    view.nameGroup.visible = false;
    view.captionGroup.visible = false;
    return;
  }
  view.empty.visible = false;
  view.photo.visible = true;
  // 置く演出：切られる → 枠へ飛ぶ → 収まる
  const endX = slot.x;
  const endY = slot.y;
  const endRot = slot.rot;
  const start = poster
    ? {
        x: poster.x + (slot.x > poster.x ? 80 : -80),
        y: poster.y - 240 * poster.s,
        rot: 0.28,
        s: 0.52,
      }
    : { x: slot.x, y: slot.y + 220, rot: 0.26, s: 0.52 };
  if (e < cutEnd) {
    const c = clamp01((e - cutStart) / (cutEnd - cutStart));
    view.photo.cut = c;
    view.photo.set({
      x: start.x,
      y: start.y,
      rotation: start.rot,
      scaleX: start.s,
      scaleY: start.s,
    });
    view.nameGroup.visible = false;
    view.captionGroup.visible = false;
    return;
  }
  view.photo.cut = 1;
  if (e < flyEnd) {
    const f = clamp01((e - cutEnd) / (flyEnd - cutEnd));
    const u = easeOutCubic(f);
    view.photo.set({
      x: start.x + (endX - start.x) * u,
      y: start.y + (endY - start.y) * u - 150 * Math.sin(Math.PI * f),
      rotation: start.rot + (endRot - start.rot) * u + 0.22 * Math.sin(Math.PI * f),
      scaleX: start.s + (1 - start.s) * u,
      scaleY: start.s + (1 - start.s) * u,
    });
    view.nameGroup.visible = false;
    view.captionGroup.visible = false;
    return;
  }
  view.photo.set({ x: endX, y: endY, rotation: endRot, scaleX: 1, scaleY: 1 });
  view.nameGroup.visible = true;
  view.captionGroup.visible = Boolean(post.caption);
}

// ---------------------------------------------------------------------------

type AnyPose = Pose;

interface BeatPageCtx {
  id: Day1BeatId;
  seed: number;
  seats: readonly Day1Seat[];
  seatIndex: Map<string, number>;
  photos: readonly CanvasImageSource[];
  today: Today;
  rigs: Rig[];
  layout: BeatLayout;
  settled: Day1Settled;
}

function seatPoster(
  ctx: BeatPageCtx,
  post: Day1Post,
): { x: number; y: number; s: number } | undefined {
  const i = ctx.seatIndex.get(post.seatId);
  if (i === undefined) return undefined;
  const f = ctx.layout.figures[i];
  return f ? { x: f.x, y: f.y, s: f.s } : undefined;
}

function buildBeatPage(ctx: BeatPageCtx): Plane[] {
  const { id, seed, seats, today, layout, rigs, settled } = ctx;
  const idx = DAY1_BEAT_IDS.indexOf(id);
  const pre = `p${idx}`;
  const text = day1BeatText(id);
  const evening = id === 'B03' ? 0.55 : 0;
  const planes = beachBase(pre, seed, evening);

  // 要求の札と留め具（焼く）
  const paper = new Plane(`${pre}:paper`, { depth: 0.48 });
  paper.cache = true;
  const req = paper.add(tag(text.request, seed + 31));
  req.set({ x: layout.tag.x, y: layout.tag.y, rotation: layout.tag.rot });
  paper.add(pin(seed + 32)).set({ x: layout.tag.x - 190, y: layout.tag.y - 62, rotation: 0.3 });

  // 空の枠・写真・名札・添え文（動く。焼かない）
  const slotsPlane = new Plane(`${pre}:slots`, { depth: 0.49 });
  const views: SlotView[] = layout.slots.map((s, j) => {
    const v = makeSlotView(s, seed + 40 + j * 7, ctx.photos, `${pre}-slot${j}`);
    slotsPlane.add(v.empty, v.photo, v.nameGroup, v.captionGroup);
    paper
      .add(pin(hash(seed, s.x)))
      .set({ x: s.x - 18, y: s.y - s.h / 2 - 4, rotation: (j - 1) * 0.14 });
    return v;
  });
  // 必要人数を超えた後置きの分：小さな写真を留める
  const overflowViews = layout.overflow.map((spot, m) => {
    const pseed = seed + 160 + m * 5;
    const photo = tornPhoto(
      ctx.photos[0] as CanvasImageSource,
      spot.w,
      spot.h,
      pseed,
      `${pre}-overflow${m}`,
    );
    photo.set({ x: spot.x, y: spot.y, rotation: spot.rot });
    photo.visible = false;
    const nameText = new TextBlock('', CAPTION_STYLE, {
      anchorX: 0.5,
      anchorY: 0.5,
      name: 'ov-name',
    });
    const namePaper = shape(
      lumpy(40, 18, pseed + 2, 0.04),
      { fill: WASHI.kinari, rough: 4, rim: 3, seed: pseed + 2 },
      'ov-name-paper',
    );
    const nameGroup = new Group('ov-name-tag');
    nameGroup.add(namePaper);
    nameGroup.add(nameText);
    nameGroup.visible = false;
    nameGroup.set({ x: spot.x, y: spot.y + spot.h / 2 + 20, rotation: spot.rot });
    slotsPlane.add(photo, nameGroup);
    return { spot, photo, nameGroup, namePaper, nameText, pseed, key: '' };
  });

  slotsPlane.animate((n, t) => {
    const posts = today.posts(id);
    views.forEach((v, j) => {
      const post = posts[j];
      const seat = post ? seats.find((s) => s.id === post.seatId) : undefined;
      syncSlot(
        v,
        post,
        seat?.name ?? '',
        ctx.photos,
        seed + 40 + j * 7,
        t,
        post ? seatPoster(ctx, post) : undefined,
        settled,
      );
    });
    overflowViews.forEach((ov, m) => {
      const post = posts[views.length + m];
      if (!post) {
        ov.photo.visible = false;
        ov.nameGroup.visible = false;
        ov.key = '';
        return;
      }
      const key = `${post.seatId}|${post.photo}`;
      if (key !== ov.key) {
        ov.key = key;
        ov.photo.image = ctx.photos[post.photo] ?? ctx.photos[0] ?? null;
        const seat = seats.find((s) => s.id === post.seatId);
        ov.nameText.text = seat?.name ?? '';
        ov.namePaper.path = lumpy(
          Math.max(34, ov.nameText.measure().boxWidth / 2 + 16),
          18,
          ov.pseed + 2,
          0.04,
        );
      }
      void n;
      const e = isSettledPost(settled, post) ? SETTLED_ELAPSED : t - post.at;
      const poster = seatPoster(ctx, post);
      const spot = ov.spot;
      const start = poster
        ? {
            x: poster.x + (spot.x > poster.x ? 60 : -60),
            y: poster.y - 220 * poster.s,
            rot: 0.24,
            s: 0.45,
          }
        : { x: spot.x, y: spot.y + 140, rot: 0.22, s: 0.45 };
      if (e < PLACE.cutStart) {
        ov.photo.visible = false;
        ov.nameGroup.visible = false;
        return;
      }
      ov.photo.visible = true;
      if (e < PLACE.cutEnd) {
        ov.photo.cut = clamp01((e - PLACE.cutStart) / (PLACE.cutEnd - PLACE.cutStart));
        ov.photo.set({
          x: start.x,
          y: start.y,
          rotation: start.rot,
          scaleX: start.s,
          scaleY: start.s,
        });
        ov.nameGroup.visible = false;
        return;
      }
      ov.photo.cut = 1;
      if (e < PLACE.flyEnd) {
        const f = clamp01((e - PLACE.cutEnd) / (PLACE.flyEnd - PLACE.cutEnd));
        const u = easeOutCubic(f);
        ov.photo.set({
          x: start.x + (spot.x - start.x) * u,
          y: start.y + (spot.y - start.y) * u - 110 * Math.sin(Math.PI * f),
          rotation: start.rot + (spot.rot - start.rot) * u + 0.2 * Math.sin(Math.PI * f),
          scaleX: start.s + (1 - start.s) * u,
          scaleY: start.s + (1 - start.s) * u,
        });
        ov.nameGroup.visible = false;
        return;
      }
      ov.photo.set({ x: spot.x, y: spot.y, rotation: spot.rot, scaleX: 1, scaleY: 1 });
      ov.nameGroup.visible = true;
    });
  });

  // キャラクター
  const chars = new Plane(`${pre}:chars`, { depth: 0.6 });
  rigs.forEach((rig, i) => {
    const f = layout.figures[i];
    const seat = seats[i];
    if (!f || !seat) return;
    rig.set({ x: f.x, y: f.y, scaleX: f.s, scaleY: f.s });
    rig.data['baseY'] = f.y;
    rig.play(f.rest, { at: 0 });
    rig.animate((n, t) => {
      const r = n as Rig;
      const myPost = today.postOf(id, seat.id);
      const sat = today.satisfiedAt(id);
      const satSettled = settled.satisfied.has(id);
      const mySettled = myPost !== undefined && isSettledPost(settled, myPost);
      r.play(f.rest, { at: 0 });
      let layerPose: AnyPose | null = null;
      let at = 0;
      if (myPost && (mySettled || t >= myPost.at + PLACE.raise)) {
        layerPose = POSES.raise;
        at = mySettled ? SETTLED_AT : myPost.at + PLACE.raise;
      } else if (sat !== null && (satSettled || t >= sat + PLACE.react)) {
        layerPose = f.react;
        at = satSettled ? SETTLED_AT : sat + PLACE.react;
      }
      if (layerPose) r.setLayer('act', layerPose, { at, blend: 280 });
      else r.setLayer('act', null, { at: 0 });
      // 写真が収まるたび、まわりが小さく跳ねる（マウント前からの写真では跳ねない）
      const posts = today.posts(id);
      const latest = posts[posts.length - 1];
      let hop = 0;
      if (latest && latest.seatId !== seat.id && !isSettledPost(settled, latest)) {
        const k = (t - (latest.at + PLACE.react)) / 520;
        if (k > 0 && k < 1) hop = Math.sin(Math.PI * k) * 14;
      }
      n.y = f.y - hop;
    });
    chars.add(rig);
  });

  // 結果の紙きれ（足りたとき、枠のまわりに散る）
  const fx = new Plane(`${pre}:fx`, { depth: 0.65 });
  const scraps: { node: ReturnType<typeof shape>; ax: number; ay: number; color: string }[] = [];
  const scrapColors = ['#e1572e', '#e9a83a', '#4f9aa8', '#8aa64e', '#a3485a', '#8a72b4'];
  for (let i = 0; i < 8; i++) {
    const node = shape(
      lumpy(17, 24, seed + 200 + i, 0.2),
      {
        fill: scrapColors[i % scrapColors.length] as string,
        rough: 3,
        rim: 2,
        seed: seed + 200 + i,
      },
      `scrap${i}`,
    );
    node.visible = false;
    fx.add(node);
    const a = (i / 8) * Math.PI * 2 + 0.3;
    scraps.push({
      node,
      ax: Math.cos(a),
      ay: Math.sin(a) * 1.15,
      color: scrapColors[i % 6] as string,
    });
  }
  const beatLines = new Plane(`${pre}:peek`, { depth: 0.97 });
  const peekGroup = new Group('peek');
  const peekColor = id === 'B01' ? '#cfe3d4' : id === 'B02' ? '#e9b48f' : '#e9a67f';
  // 次のページの紙の上端が、画面の下からのぞく（ボタンではなく、紙の縁）
  peekGroup.add(
    shape(
      rect(-700, -110, 700, 330),
      { fill: peekColor, rough: 10, rim: 8, seed: seed + 220, mottle: 0.35, fibers: 0.25 },
      'peek-paper',
    ),
  );
  const peekText = peekGroup.add(
    new TextBlock(DAY1_LABELS.peek, PICKER_NOTE, { anchorX: 0.5, anchorY: 0.5 }),
  );
  peekText.set({ y: -34 });
  peekGroup.visible = false;
  beatLines.add(peekGroup);
  fx.animate((_n, t) => {
    const sat = today.satisfiedAt(id);
    const satSettled = settled.satisfied.has(id);
    const posts = today.posts(id);
    const n = layout.slots.length;
    const originSlot = layout.slots[(posts.length - 1) % n] ?? layout.slots[0];
    const ox = originSlot?.x ?? 540;
    const oy = originSlot?.y ?? 860;
    scraps.forEach((s, i) => {
      // マウント前に充足していたビートでは紙きれを散らし直さない
      if (sat === null || satSettled) {
        s.node.visible = false;
        return;
      }
      const e = (t - (sat + PLACE.raise)) / 1100;
      if (e < 0 || e > 1) {
        s.node.visible = false;
        return;
      }
      const rad = 120 + easeOutCubic(e) * 190 + (i % 2) * 30;
      s.node.visible = true;
      s.node.set({
        x: ox + s.ax * rad,
        y: oy + s.ay * rad - 30 * Math.sin(Math.PI * e),
        rotation: s.ax * 2.4 * e + i,
        scaleX: 1 - 0.3 * e,
        scaleY: 1 - 0.3 * e,
        opacity: 1 - e * e,
      });
    });
    if (sat === null) {
      peekGroup.visible = false;
      return;
    }
    if (satSettled) {
      // のぞく紙も出し切った状態から始める
      peekGroup.visible = true;
      peekGroup.set({ x: 540, y: 1900 });
      return;
    }
    const k = clamp01((t - (sat + 1200)) / 650);
    if (k <= 0) {
      peekGroup.visible = false;
      return;
    }
    peekGroup.visible = true;
    const y = 2460 - easeOutCubic(k) * (2460 - 1900);
    peekGroup.set({ x: 540, y });
  });

  // 語りの帯
  const bandPlane = new Plane(`${pre}:band`, { depth: 0.8 });
  bandPlane.cache = true;
  const b = band(
    text.heading,
    text.narration,
    seed + 70,
    layout.band.x,
    layout.band.y,
    layout.band.rot,
  );
  bandPlane.add(b);

  return [...planes, paper, slotsPlane, chars, fx, beatLines, bandPlane];
}

/** 「今日はここまで」：夕日が海に沈み、六人が海を背に座って一日を終える */
function buildEndPage(ctx: { seed: number; seats: readonly Day1Seat[]; rigs: Rig[] }): Plane[] {
  const { seed, seats, rigs } = ctx;
  const pre = 'p3';
  const planes = beachBase(pre, seed, 0.85);

  const chars = new Plane(`${pre}:chars`, { depth: 0.6 });
  const spots: { x: number; y: number; s: number; pose: Pose }[] = [
    { x: 130, y: 1620, s: 1.12, pose: POSES.sitBack },
    { x: 400, y: 1600, s: 1.1, pose: POSES.sitBack },
    { x: 700, y: 1620, s: 1.12, pose: POSES.sitBack },
    { x: 200, y: 1930, s: 1.55, pose: POSES.sitBack },
    { x: 540, y: 1950, s: 1.6, pose: MORE.leanSit(1) },
    { x: 880, y: 1930, s: 1.55, pose: POSES.sitBack },
  ];
  rigs.forEach((rig, i) => {
    const p = spots[i];
    if (!p || !seats[i]) return;
    rig.set({ x: p.x, y: p.y, scaleX: p.s, scaleY: p.s });
    rig.play(p.pose, { at: 0 });
    rig.boil = { angle: 1.2, offset: 1.6 };
    chars.add(rig);
  });

  // 「今日はここまで」の紙（鳥の子の帯に、大きな柿の見出し）
  const bandPlane = new Plane(`${pre}:band`, { depth: 0.8 });
  bandPlane.cache = true;
  const g = new Group('end-band');
  const t = g.add(
    new TextBlock(DAY1_LABELS.end, END_STYLE, { anchorX: 0.5, anchorY: 0.5, name: 'end-text' }),
  );
  const m = t.measure();
  const w = m.boxWidth + 120;
  const h = m.height + 84;
  g.add(
    shape(
      roundish(w, h, seed + 300),
      { fill: WASHI.torinoko, rough: 11, rim: 8, seed: seed + 300 },
      'end-paper',
    ),
  ).z = -1;
  g.set({ x: 540, y: 330, rotation: -0.02 });
  bandPlane.add(g);

  return [...planes, chars, bandPlane];
}

// ---------------------------------------------------------------------------
// 写真選択の紙（UI）

interface PendingPick {
  beatId: Day1BeatId;
  beatIndex: number;
  slotIndex: number;
}

const PICKER = {
  cx: 540,
  cy: 930,
  w: 880,
  h: 1040,
  optW: 210,
  optH: 152,
  options: [
    { x: 540 - 270, y: 930 - 190 },
    { x: 540, y: 930 - 190 },
    { x: 540 + 270, y: 930 - 190 },
    { x: 540 - 270, y: 930 - 10 },
    { x: 540, y: 930 - 10 },
    { x: 540 + 270, y: 930 - 10 },
  ],
  caption: { x: 540, y: 930 + 250, w: 700, h: 120 },
  place: { x: 540 + 170, y: 930 + 430, w: 360, h: 120 },
  cancel: { x: 540 - 240, y: 930 + 430, w: 240, h: 100 },
} as const;

function buildPickerPlane(
  seed: number,
  photos: readonly CanvasImageSource[],
  pad: string,
): {
  plane: Plane;
  sel: Group;
  title: TextBlock;
  note: TextBlock;
  captionLabel: TextBlock;
  countText: TextBlock;
  placeText: TextBlock;
  cancelText: TextBlock;
  optionPhotos: ReturnType<typeof tornPhoto>[];
} {
  const plane = new Plane(`${pad}-picker`, { depth: 1.5 });
  plane.visible = false;
  // 下に敷く色付きの紙（画面を少し暗くする。押せる所を示す）
  plane.add(
    new Shape(rect(-200, -400, 1280, 2500), flat({ fill: 'rgba(59,45,39,0.34)' }), 'picker-dim'),
  );
  const panel = new Group('picker-panel');
  panel.set({ x: PICKER.cx, y: PICKER.cy, rotation: -0.008 });
  plane.add(panel);
  panel.add(
    shape(
      roundish(PICKER.w, PICKER.h, seed + 501),
      { fill: WASHI.kinari, rough: 11, rim: 8, seed: seed + 501, mottle: 0.4 },
      'picker-paper',
    ),
  );
  const title = panel.add(
    new TextBlock(DAY1_LABELS.pickerTitle, PICKER_TITLE, { anchorX: 0.5, anchorY: 0.5 }),
  );
  title.set({ y: -PICKER.h / 2 + 92 });
  const note = panel.add(
    new TextBlock(DAY1_LABELS.pickerNote, PICKER_NOTE, { anchorX: 0.5, anchorY: 0.5 }),
  );
  note.set({ y: -PICKER.h / 2 + 158 });

  // 選んだ写真の後ろに敷く色紙
  const sel = new Group('picker-selected');
  sel.visible = false;
  sel.add(
    shape(
      roundish(PICKER.optW + 56, PICKER.optH + 56, seed + 502),
      { fill: '#e7652f', rough: 8, rim: 5, seed: seed + 502 },
      'sel-paper',
    ),
  );
  panel.add(sel);

  const optionPhotos: ReturnType<typeof tornPhoto>[] = [];
  PICKER.options.forEach((o, i) => {
    const img = photos[i % Math.max(1, photos.length)];
    const p = tornPhoto(
      img as CanvasImageSource,
      PICKER.optW,
      PICKER.optH,
      seed + 510 + i,
      `option${i}`,
    );
    p.set({ x: o.x, y: o.y, rotation: (i % 2 ? 1 : -1) * 0.02 });
    plane.add(p);
    optionPhotos.push(p);
  });

  // ひとことの紙
  const capG = new Group('picker-caption');
  capG.set({ x: PICKER.caption.x - PICKER.cx, y: PICKER.caption.y - PICKER.cy });
  capG.add(
    shape(
      roundish(PICKER.caption.w, PICKER.caption.h, seed + 520),
      { fill: '#f7efde', rough: 6, rim: 5, seed: seed + 520, mottle: 0.3 },
      'caption-field',
    ),
  );
  const captionLabel = capG.add(
    new TextBlock(DAY1_LABELS.captionLabel, PICKER_NOTE, { anchorX: 0, anchorY: 0.5 }),
  );
  captionLabel.set({ x: -PICKER.caption.w / 2 + 26, y: -PICKER.caption.h / 2 + 28 });
  const countText = capG.add(
    new TextBlock(`0/${MAX_CAPTION}`, PICKER_NOTE, { anchorX: 1, anchorY: 0.5 }),
  );
  countText.set({ x: PICKER.caption.w / 2 - 24, y: PICKER.caption.h / 2 - 24 });
  panel.add(capG);

  // 置く・やめるの紙
  const placeG = new Group('picker-place');
  placeG.set({ x: PICKER.place.x - PICKER.cx, y: PICKER.place.y - PICKER.cy });
  placeG.add(
    shape(
      roundish(PICKER.place.w, PICKER.place.h, seed + 530),
      { fill: WASHI.torinoko, rough: 8, rim: 6, seed: seed + 530 },
      'place-paper',
    ),
  );
  const placeText = placeG.add(
    new TextBlock(DAY1_LABELS.place, STYLE.request, { anchorX: 0.5, anchorY: 0.5 }),
  );
  placeText.set({ y: 2 });
  panel.add(placeG);

  const cancelG = new Group('picker-cancel');
  cancelG.set({ x: PICKER.cancel.x - PICKER.cx, y: PICKER.cancel.y - PICKER.cy });
  cancelG.add(
    shape(
      roundish(PICKER.cancel.w, PICKER.cancel.h, seed + 540),
      { fill: '#eadfc8', rough: 7, rim: 5, seed: seed + 540 },
      'cancel-paper',
    ),
  );
  const cancelText = cancelG.add(
    new TextBlock(DAY1_LABELS.cancel, STYLE.name, { anchorX: 0.5, anchorY: 0.5 }),
  );
  cancelText.set({ y: 2 });
  panel.add(cancelG);

  return { plane, sel, title, note, captionLabel, countText, placeText, cancelText, optionPhotos };
}

// ---------------------------------------------------------------------------
// 昼の一日を動かす

export interface Day1Handle {
  readonly pager: Pager;
  readonly today: Today;
  readonly sim: SimLike | null;
  readonly ready: Promise<unknown>;
  /** 毎フレーム呼ぶ（時計の時刻 t） */
  update(t: number): void;
  /** 触れた（設計空間の座標）。写真選択の紙もここで扱う */
  tap(x: number, y: number, t: number): boolean;
  /** DOM の入力からひとことを渡す */
  setCaption(text: string): void;
  getCaption(): string;
  /** 写真選択の紙を閉じる */
  closePicker(): void;
  /** いまの UI の状態 */
  ui(): Day1Ui;
  /** 番号の写真を本人の席で今すぐ置く（撮影・試験用。Today.post をそのまま使う） */
  placeSelf(beatId: Day1BeatId, photo: number, caption: string, at: number): boolean;
  /** 空の枠の中心（触る確認・撮影用。設計空間） */
  slotCenter(beatId: Day1BeatId, slotIndex: number): { x: number; y: number };
  /** 写真選択の紙の選択肢の中心（設計空間） */
  pickerOption(index: number): { x: number; y: number } | undefined;
  /** 破棄（イベントを外す） */
  dispose(): void;
}

export function createDay1(stage: Stage, o: Day1Options): Day1Handle {
  const seed = o.seed ?? 1;
  if (o.seats.length !== 6) throw new Error('六席が必要です');
  // 自分の印は selfId から決める（07 が渡した look の self を上書きしない）
  const seats: Day1Seat[] = o.seats.map((s) => ({
    ...s,
    look: { ...s.look, name: s.name, self: s.id === o.selfId },
  }));
  if (!seats.some((s) => s.id === o.selfId)) throw new Error('自分の席が六席にいません');
  const seatIndex = new Map(seats.map((s, i) => [s.id, i]));
  const photos = o.photos;
  if (photos.length === 0) throw new Error('写真がありません');
  const today = o.today ?? new Today({ day: 1, now: 0 });
  // マウント時点で既にある投稿・充足を記録する（再訪時は置き終わった状態で描く）
  const settled = recordSettled(today);

  // 六人のリグ（ページごとに同じ姿を使い回さず、ページの層へ入れる）
  const makeRigs = (salt: number): Rig[] =>
    seats.map((s) => createFigure({ look: s.look, seed: hash(seed + salt, s.id), name: s.name }));

  const pages = [
    {
      persist: (DAY1_PERSIST[0] ?? {}) as never,
      build: () =>
        buildBeatPage({
          id: 'B01',
          seed: seed * 100 + 1,
          seats,
          seatIndex,
          photos,
          today,
          rigs: makeRigs(1),
          layout: BEAT_LAYOUTS.B01,
          settled,
        }),
    },
    {
      persist: (DAY1_PERSIST[1] ?? {}) as never,
      build: () =>
        buildBeatPage({
          id: 'B02',
          seed: seed * 100 + 2,
          seats,
          seatIndex,
          photos,
          today,
          rigs: makeRigs(2),
          layout: BEAT_LAYOUTS.B02,
          settled,
        }),
    },
    {
      persist: (DAY1_PERSIST[2] ?? {}) as never,
      build: () =>
        buildBeatPage({
          id: 'B03',
          seed: seed * 100 + 3,
          seats,
          seatIndex,
          photos,
          today,
          rigs: makeRigs(3),
          layout: BEAT_LAYOUTS.B03,
          settled,
        }),
    },
    {
      persist: (DAY1_PERSIST[3] ?? {}) as never,
      build: () => buildEndPage({ seed: seed * 100 + 4, seats, rigs: makeRigs(4) }),
    },
  ];
  const pager = new Pager(stage, {
    pages,
    canAdvance: (i) => today.canAdvance(i),
    config: { farDistance: 1.45, nearDistance: 1.95 },
  });
  persistent(pager, seed);
  duskPlane(pager, seed);

  // 写真選択の紙
  const picker = buildPickerPlane(seed, photos, 'day1-ui');
  const uiPlane = picker.plane;
  stage.scene.add(uiPlane);
  let pending: PendingPick | null = null;
  let selected = -1;
  let caption = '';

  const emitUi = () => {
    o.onUi?.({
      open: pending !== null,
      caption,
      count: captionLength(caption),
      max: MAX_CAPTION,
      captionRect: pending
        ? {
            x: PICKER.caption.x - PICKER.caption.w / 2,
            y: PICKER.caption.y - PICKER.caption.h / 2,
            w: PICKER.caption.w,
            h: PICKER.caption.h,
          }
        : null,
    });
  };

  const openPicker = (beatId: Day1BeatId, beatIndex: number, slotIndex: number) => {
    pending = { beatId, beatIndex, slotIndex };
    selected = -1;
    caption = '';
    uiPlane.visible = true;
    picker.sel.visible = false;
    picker.placeText.opacity = 0.4;
    picker.countText.text = `0/${MAX_CAPTION}`;
    emitUi();
  };

  const closePicker = () => {
    if (!pending) return;
    pending = null;
    selected = -1;
    caption = '';
    uiPlane.visible = false;
    emitUi();
  };

  const commitPicker = (t: number): boolean => {
    if (!pending || selected < 0) return false;
    if (!Number.isInteger(selected) || selected >= photos.length) return false;
    if (captionLength(caption) > MAX_CAPTION) return false;
    try {
      today.post(pending.beatId, { seatId: o.selfId, photo: selected, caption }, t);
    } catch {
      return false;
    }
    closePicker();
    return true;
  };

  const sim: SimLike | null = o.sim ?? null;

  let nightFired = false;
  const update = (t: number) => {
    // 開いたビートがあれば仲間の投稿を進める（ステージの時刻で）
    sim?.tick(t, today);
    // ページが 3（今日はここまで）に止まったら一日を閉じて夜へ
    if (!nightFired && pager.target === 3 && Math.abs(pager.progress - 3) < 1e-6) {
      nightFired = true;
      today.endDay(t);
      o.onNight?.();
    }
    pager.update(t);
    // 写真選択の紙の上で使う時刻を覚えておく
  };

  const hitRect = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) =>
    Math.abs(x - r.x) <= r.w / 2 && Math.abs(y - r.y) <= r.h / 2;

  const tap = (x: number, y: number, t: number): boolean => {
    if (pending) {
      // 選択肢
      for (let i = 0; i < PICKER.options.length; i++) {
        const op = PICKER.options[i];
        if (!op) continue;
        if (
          Math.abs(x - op.x) <= PICKER.optW / 2 + 24 &&
          Math.abs(y - op.y) <= PICKER.optH / 2 + 24
        ) {
          selected = i % photos.length;
          picker.sel.visible = true;
          picker.sel.set({ x: op.x - PICKER.cx, y: op.y - PICKER.cy, rotation: -0.02 });
          picker.placeText.opacity = 1;
          return true;
        }
      }
      if (hitRect(x, y, PICKER.place)) return commitPicker(t);
      if (hitRect(x, y, PICKER.cancel)) {
        closePicker();
        return true;
      }
      // 紙の外を触ったら閉じる
      if (
        Math.abs(x - PICKER.cx) > PICKER.w / 2 + 20 ||
        Math.abs(y - PICKER.cy) > PICKER.h / 2 + 20
      ) {
        closePicker();
        return true;
      }
      return true;
    }
    // 止まっているページで、空の枠を触ったら写真選択を開く
    if (pager.dragging) return false;
    const page = Math.round(pager.progress);
    if (Math.abs(pager.progress - page) > 0.01) return false;
    const beatId = today.beatAtPage(page);
    if (!beatId) return false;
    const layout = BEAT_LAYOUTS[beatId];
    const posts = today.posts(beatId);
    // 本人がまだ置いていなければ、すでに埋まった枠・後置きの小さな写真も触って置ける（D2）
    if (today.postOf(beatId, o.selfId)) return false;
    for (let j = 0; j < layout.slots.length; j++) {
      const s = layout.slots[j];
      if (!s) continue;
      if (Math.abs(x - s.x) <= s.w / 2 + 34 && Math.abs(y - s.y) <= s.h / 2 + 34) {
        openPicker(beatId, page, posts.length > j ? posts.length : j);
        return true;
      }
    }
    for (let m = 0; m < layout.overflow.length; m++) {
      if (!posts[layout.slots.length + m]) continue;
      const spot = layout.overflow[m];
      if (!spot) continue;
      if (Math.abs(x - spot.x) <= spot.w / 2 + 26 && Math.abs(y - spot.y) <= spot.h / 2 + 26) {
        openPicker(beatId, page, posts.length);
        return true;
      }
    }
    return false;
  };

  return {
    pager,
    today,
    sim,
    ready: day1FontReady(seats.map((s) => s.name)),
    update,
    tap,
    setCaption(text: string) {
      caption = text;
      picker.countText.text = `${captionLength(text)}/${MAX_CAPTION}`;
      emitUi();
    },
    getCaption: () => caption,
    closePicker,
    ui: () => ({
      open: pending !== null,
      caption,
      count: captionLength(caption),
      max: MAX_CAPTION,
      captionRect: pending
        ? {
            x: PICKER.caption.x - PICKER.caption.w / 2,
            y: PICKER.caption.y - PICKER.caption.h / 2,
            w: PICKER.caption.w,
            h: PICKER.caption.h,
          }
        : null,
    }),
    placeSelf(beatId, photo, cap, at) {
      if (captionLength(cap) > MAX_CAPTION) return false;
      try {
        today.post(beatId, { seatId: o.selfId, photo, caption: cap }, at);
      } catch {
        return false;
      }
      return true;
    },
    slotCenter(beatId, slotIndex) {
      const s = BEAT_LAYOUTS[beatId].slots[slotIndex] ?? BEAT_LAYOUTS[beatId].slots[0];
      return s ? { x: s.x, y: s.y } : { x: 540, y: 900 };
    },
    pickerOption(index) {
      const op = PICKER.options[index % PICKER.options.length];
      return op ? { x: op.x, y: op.y } : undefined;
    },
    dispose() {
      stage.scene.remove(uiPlane);
    },
  };
}
