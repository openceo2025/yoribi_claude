// 昼：場面 1（B07、3 日目の朝）と場面 2（B08、同じ日の昼）。めくり（Pager）で行き来する。
//
// 層（depth）：空 0 ／太陽 0.05 ／遠い山 0.1 ／海 0.15（ここまで残る層）
//             砂と木 0.35 ／波打ち際 0.37 ／葉 0.4 ／枠 0.5 ／人 0.6 ／語りの帯 0.8 ／手前 0.95
// 色はすべて刷り色の掛け合わせ。動かない紙は焼く（cache）。

import {
  circle,
  ease,
  ellipse,
  Group,
  hash,
  lerpPose,
  material,
  noise1,
  Pager,
  Plane,
  poseFn,
  rng,
  roundRect,
  Shape,
  svg,
  TextBlock,
  type Interpolatable,
  type Node,
  type PageDef,
  type Pose,
  type Rig,
  type Stage,
} from '@yoribi/stage';
import { CAST, createFigure, itemNode, POSES, selfMark, type PoseName } from './figure.ts';
import { hangCord, makeFrame, type Frame } from './frames.ts';
import { paperCut, print, printLayer, type InkLayer, type InkName } from './inks.ts';
import { carve, lobed } from './shapes.ts';
import { beatText, headStyle, narrationStyle, requestStyle } from './text.ts';

export const HORIZON = 940;

// ---------------------------------------------------------------------------
// 残る層（空・太陽・遠い山・海）

interface SkyV {
  y: number;
  k: number;
  b: number;
}
interface SunV {
  x: number;
  y: number;
  r: number;
  yA: number;
  rA: number;
  kA: number;
}

export const DAY_PERSIST: Record<string, Interpolatable>[] = [
  {
    sky: { y: 0.24, k: 0.2, b: 0.0 },
    sun: { x: 860, y: 770, r: 150, yA: 1, rA: 0.72, kA: 0 },
  },
  {
    sky: { y: 0.13, k: 0.1, b: 0.05 },
    sun: { x: 870, y: 320, r: 118, yA: 0.95, rA: 0.06, kA: 0.3 },
  },
];

const P = print;

function dynamic(read: (node: Node) => InkLayer[], grain = 1) {
  return material((ctx, path, s) => {
    read(s.node).forEach((L, i) => {
      ctx.save();
      printLayer(ctx, path, s, L, { grain }, i);
      ctx.restore();
    });
  }, 10);
}

function onChange(node: Node, fn: (v: Interpolatable) => void) {
  let last = '';
  return (_p: Plane, v: Interpolatable) => {
    const key = JSON.stringify(v);
    if (key === last) return;
    last = key;
    fn(v);
    node.invalidate();
  };
}

export function addDayPersistent(pager: Pager, seed: number): void {
  // 空：刷り色を薄く 2〜3 版。ローラーのむらが見えるよう、むらを強めに
  const sky = new Plane('sky', { depth: 0, persist: 'sky' });
  sky.cache = true;
  const skyShape = sky.add(
    new Shape(
      carve(roundRect(1500, 3200), seed),
      dynamic((n) => {
        const v = n.data['sky'] as SkyV | undefined;
        if (!v) return [];
        return [
          { ink: 'Y', a: v.y },
          { ink: 'K', a: v.k },
          { ink: 'B', a: v.b },
        ];
      }, 1.5),
      'sky',
    ),
  );
  skyShape.set({ x: 540, y: 960 });
  // 雲は紙の白で抜く
  sky
    .add(
      new Shape(
        carve(lobed(0, 0, 170, 52, 6, 0.22, 0.4), seed + 2, { amp: 2 }),
        paperCut(),
        'cloud1',
      ),
    )
    .set({ x: 760, y: 560 });
  sky
    .add(
      new Shape(
        carve(lobed(0, 0, 110, 36, 5, 0.25, 1.1), seed + 3, { amp: 2 }),
        paperCut(),
        'cloud2',
      ),
    )
    .set({ x: 980, y: 700 });
  pager.addPersistent(
    sky,
    onChange(sky, (v) => (skyShape.data['sky'] = v)),
  );

  // 太陽：山吹と朱の 2 版。朝は朱が濃く（橙）、昼は山吹だけ（淡い黄）
  const sunP = new Plane('sun', { depth: 0.05, persist: 'sun' });
  sunP.cache = true;
  const disc = sunP.add(
    new Shape(
      carve(circle(100), seed + 5, { amp: 1.2 }),
      dynamic((n) => {
        const v = n.data['sun'] as SunV | undefined;
        if (!v) return [];
        return [
          { ink: 'Y', a: v.yA },
          { ink: 'R', a: v.rA },
          { ink: 'K', a: v.kA },
        ];
      }),
      'sun',
    ),
  );
  pager.addPersistent(
    sunP,
    onChange(sunP, (v) => {
      const s = v as unknown as SunV;
      disc.set({ x: s.x, y: s.y, scaleX: s.r / 100, scaleY: s.r / 100 });
      disc.data['sun'] = s;
    }),
  );

  // 遠い山（島）：2 枚の藍の薄刷りが重なって、重なりが濃くなる
  const far = new Plane('mountains', { depth: 0.1, persist: 'mountains' });
  far.cache = true;
  far.isolate = true; // 山どうしは掛け合わせ、後ろの太陽と空は抜く
  far.add(
    new Shape(
      carve(
        svg(
          `M 380 ${HORIZON + 4} C 470 820 560 760 650 742 C 720 730 760 700 820 690 C 900 700 980 770 1060 800 C 1120 820 1180 860 1220 ${HORIZON + 4} Z`,
        ),
        seed + 7,
        { amp: 3, wave: 90 },
      ),
      P(
        [
          { ink: 'B', a: 0.3 },
          { ink: 'K', a: 0.28 },
        ],
        { base: true },
      ),
      'ridge1',
    ),
  );
  far.add(
    new Shape(
      carve(
        svg(
          `M 640 ${HORIZON + 4} C 700 860 780 820 860 812 C 940 806 1010 850 1100 880 L 1100 ${HORIZON + 4} Z`,
        ),
        seed + 8,
        { amp: 3, wave: 90 },
      ),
      P(
        [
          { ink: 'B', a: 0.38 },
          { ink: 'Y', a: 0.22 },
        ],
        { base: true },
      ),
      'ridge2',
    ),
  );
  far.add(
    new Shape(
      carve(
        svg(`M -60 ${HORIZON + 4} C -20 880 60 850 130 858 C 180 864 220 900 260 ${HORIZON + 4} Z`),
        seed + 9,
        { amp: 2.5, wave: 70 },
      ),
      P(
        [
          { ink: 'B', a: 0.34 },
          { ink: 'K', a: 0.2 },
        ],
        { base: true },
      ),
      'islet',
    ),
  );
  pager.addPersistent(far, () => {});

  // 海：藍に山吹を少し（青緑）。白い波の線は紙で抜く
  const sea = new Plane('sea', { depth: 0.15, persist: 'sea' });
  sea.cache = true;
  sea
    .add(
      new Shape(
        carve(roundRect(1500, 1700), seed + 11, { amp: 2 }),
        P(
          [
            { ink: 'B', a: 0.5 },
            { ink: 'Y', a: 0.2 },
          ],
          { grain: 1.3, base: 'over' },
        ),
        'sea',
      ),
    )
    .set({ x: 540, y: HORIZON + 850 });
  const r = rng(seed + 13);
  for (let i = 0; i < 14; i++) {
    const y = HORIZON + 30 + i * 26 + r.range(-6, 6);
    const x = r.range(40, 1040);
    const w = r.range(40, 120) * (0.5 + i / 14);
    sea
      .add(
        new Shape(
          carve(roundRect(w, 6 + i * 0.5, 3), seed + 20 + i, { amp: 0.6, step: 3 }),
          P([{ ink: 'B', a: 0.35 }]),
          `dash${i}`,
        ),
      )
      .set({ x, y });
  }
  pager.addPersistent(sea, () => {});
}

// ---------------------------------------------------------------------------
// 写真の置き方（場面 1 の 3 枚目）：時刻の関数

export interface PlaceState {
  /** 置き始めた時刻（ms）。null なら置いていない */
  start: number | null;
}

/** 置く演出の区切り（置き始めからの ms） */
export const PLACE = {
  cutEnd: 700,
  flyStart: 850,
  flyEnd: 1650,
  raiseStart: 1850,
  raiseEnd: 2500,
  reactStart: 2300,
  done: 3600,
} as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function placeU(place: PlaceState, t: number): number {
  return place.start === null ? -1 : t - place.start;
}

// ---------------------------------------------------------------------------
// 部品

function plane(
  name: string,
  depth: number,
  o: { cache?: boolean; multiply?: boolean } = {},
): Plane {
  const p = new Plane(name, { depth });
  if (o.cache) p.cache = true;
  if (o.multiply) p.blend = 'multiply';
  return p;
}

/** 語りの帯：紙の白の札。小見出しは朱、語りは葡萄墨。左に山吹の細い版。 */
function band(id: 'B07' | 'B08', seed: number, texts: TextBlock[]): Group {
  const t = beatText(id);
  const g = new Group('band');
  const head = g.add(new TextBlock(t.head, headStyle, { name: 'head' }));
  const body = g.add(new TextBlock(t.narration, narrationStyle, { name: 'narration' }));
  head.blend = 'multiply';
  body.blend = 'multiply';
  texts.push(head, body);
  const hm = head.measure();
  const bm = body.measure();
  const padX = 56;
  const padY = 44;
  const w = Math.max(hm.boxWidth, bm.boxWidth) + padX * 2;
  const h = padY * 2 + hm.height + 18 + bm.height;
  const paper = g.add(
    new Shape(
      carve(roundRect(w, h, 10, w / 2, h / 2), seed, { amp: 2.2 }),
      P([], { base: 'over' }),
      'paper',
    ),
  );
  paper.z = -2;
  // 山吹の細い版（版ずれで、紙の端から少しはみ出す）
  g.add(
    new Shape(
      carve(roundRect(14, h - 50, 7, 26, h / 2), seed + 1, { amp: 1 }),
      P([{ ink: 'Y' }]),
      'accent',
    ),
  ).z = -1;
  // 朱の罫
  g.add(
    new Shape(
      carve(roundRect(hm.boxWidth, 5, 2, padX + hm.boxWidth / 2, padY + hm.height + 8), seed + 2, {
        amp: 0.6,
        step: 3,
      }),
      P([{ ink: 'R', a: 0.8 }]),
      'rule',
    ),
  ).z = -1;
  head.set({ x: padX, y: padY });
  body.set({ x: padX, y: padY + hm.height + 18 });
  g.pivotX = w / 2;
  g.pivotY = h / 2;
  g.data['size'] = [w, h];
  return g;
}

/** 要求の札（紐で吊るす。揺れる）。 */
function requestTag(id: 'B07' | 'B08', seed: number, texts: TextBlock[]): Group {
  const t = beatText(id);
  const g = new Group('request');
  const text = g.add(
    new TextBlock(t.request, requestStyle, { anchorX: 0.5, anchorY: 0.5, name: 'request' }),
  );
  text.blend = 'multiply';
  texts.push(text);
  const m = text.measure();
  const w = m.boxWidth + 64;
  const h = m.height + 46;
  const top = 64;
  text.set({ y: top + h / 2 });
  g.add(
    new Shape(
      carve(roundRect(w, h, 8, 0, top + h / 2), seed, { amp: 1.6 }),
      P([{ ink: 'K', a: 0.28 }], { base: 'over' }),
      'tag',
    ),
  ).z = -1;
  // 紐と、札の穴
  g.add(
    new Shape(
      carve('M -2 0 L 2 0 L 3 70 L -3 70 Z', seed + 1, { amp: 0.4, step: 3 }),
      P([{ ink: 'N', a: 0.75 }]),
      'string',
    ),
  ).z = -2;
  g.add(
    new Shape(
      carve(circle(7, 0, top + 16), seed + 2, { amp: 0.3, step: 2 }),
      P([{ ink: 'N', a: 0.7 }]),
      'hole',
    ),
  );
  return g;
}

function sway(node: Node, amount: number, period: number, phase = 0): void {
  node.animate((n, t) => {
    n.rotation =
      ((n.data['rot0'] as number | undefined) ?? 0) +
      amount * Math.sin((t / period + phase) * Math.PI * 2);
  });
}

/** 椰子の幹（細長く反った形。節の縞）。 */
function palmTrunk(
  seed: number,
  base: [number, number],
  top: [number, number],
  bend: number,
  w0 = 64,
  w1 = 38,
): Shape {
  const [bx, by] = base;
  const [tx, ty] = top;
  const mx = (bx + tx) / 2 + bend;
  const my = (by + ty) / 2;
  const d = `M ${bx - w0 / 2} ${by} Q ${mx - (w0 + w1) / 4} ${my} ${tx - w1 / 2} ${ty} L ${tx + w1 / 2} ${ty} Q ${mx + (w0 + w1) / 4} ${my} ${bx + w0 / 2} ${by} Z`;
  return new Shape(
    carve(d, seed, { amp: 2 }),
    P([
      { ink: 'Y', a: 0.6 },
      { ink: 'R', a: 0.5 },
      { ink: 'N', a: 0.25 },
      { ink: 'N', a: 0.22, pattern: { kind: 'stripesH', spacing: 34, width: 9 } },
    ]),
    'trunk',
  );
}

/** 椰子の葉の 1 枚（付け根が原点、右へ伸びる。切れ込みつき）。 */
function frond(seed: number, len: number, droop: number): Shape {
  const pts: string[] = [];
  const n = 9;
  const up: string[] = [];
  const down: string[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = len * u;
    const y = droop * u * u;
    const w = 46 * Math.sin(Math.PI * Math.min(1, u * 1.08)) * (1 - u * 0.3);
    const notch = i % 2 ? 0.55 : 1;
    up.push(`${x.toFixed(1)} ${(y - w * notch).toFixed(1)}`);
    down.push(`${x.toFixed(1)} ${(y + w * notch * 0.8).toFixed(1)}`);
  }
  pts.push(...up, ...down.reverse());
  return new Shape(
    carve(`M ${pts.join(' L ')} Z`, seed, { amp: 1.2, step: 4 }),
    P(
      [
        { ink: 'B', a: 0.72 },
        { ink: 'Y', a: 0.95 },
      ],
      { base: true },
    ),
    'frond',
  );
}

function palmCrown(
  seed: number,
  at: [number, number],
  scale: number,
  specs: [number, number, number][],
): Group {
  const g = new Group('crown');
  g.set({ x: at[0], y: at[1], scaleX: scale, scaleY: scale });
  specs.forEach(([angle, len, droop], i) => {
    const f = g.add(frond(seed + i * 7, len, droop));
    f.data['rot0'] = (angle * Math.PI) / 180;
    f.rotation = f.data['rot0'] as number;
    sway(f, 0.035 + (i % 3) * 0.01, 2600 + i * 310, i * 0.17);
  });
  // 実（朱と葡萄墨）
  (
    [
      [-14, 14],
      [12, 18],
      [0, 30],
    ] as const
  ).forEach(([x, y], i) =>
    g
      .add(
        new Shape(
          carve(circle(17), seed + 40 + i, { amp: 0.8, step: 3 }),
          P(
            [
              { ink: 'Y', a: 0.8 },
              { ink: 'R', a: 0.6 },
              { ink: 'N', a: 0.3 },
            ],
            { base: 'over' },
          ),
          `nut${i}`,
        ),
      )
      .set({ x, y, z: 5 }),
  );
  return g;
}

/** 浜の波打ち際：紙の白の泡の帯が、寄せては返す。 */
function foam(seed: number, d: string, period: number, reach: number): Shape {
  const s = new Shape(carve(d, seed, { amp: 2.4, wave: 50 }), paperCut(), 'foam');
  s.animate((n, t) => {
    const u = Math.sin((t / period) * Math.PI * 2);
    n.y = reach * u;
  });
  return s;
}

/** 大きな葉（画面の端から入りこむ）。付け根が原点。 */
function bigLeaf(seed: number, len: number, wid: number, inks: InkLayer[]): Shape {
  const d = `M 0 0 C ${len * 0.2} ${-wid} ${len * 0.75} ${-wid * 0.9} ${len} 0 C ${len * 0.7} ${wid * 0.7} ${len * 0.25} ${wid * 0.8} 0 0 Z`;
  return new Shape(carve(d, seed, { amp: 2, wave: 70 }), P(inks, { base: true }), 'leaf');
}

const GREEN: InkLayer[] = [
  { ink: 'B', a: 0.62 },
  { ink: 'Y', a: 0.95 },
];
const GREEN_LIGHT: InkLayer[] = [
  { ink: 'B', a: 0.45 },
  { ink: 'Y', a: 0.9 },
];

function rock(seed: number, w: number, h: number, inks: InkLayer[]): Shape {
  const d = `M ${-w / 2} 0 C ${-w / 2} ${-h * 0.6} ${-w * 0.25} ${-h} ${w * 0.05} ${-h} C ${w * 0.35} ${-h} ${w / 2} ${-h * 0.55} ${w / 2} 0 Z`;
  return new Shape(carve(d, seed, { amp: 2.4, wave: 50 }), P(inks), 'rock');
}

const ROCK: InkLayer[] = [
  { ink: 'N', a: 0.42 },
  { ink: 'B', a: 0.3 },
  { ink: 'K', a: 0.3 },
];
const SAND: InkLayer[] = [
  { ink: 'Y', a: 0.44 },
  { ink: 'K', a: 0.24 },
];
const SAND_NEAR: InkLayer[] = [
  { ink: 'Y', a: 0.55 },
  { ink: 'K', a: 0.34 },
  { ink: 'R', a: 0.08 },
];
const WOOD: InkLayer[] = [
  { ink: 'Y', a: 0.55 },
  { ink: 'R', a: 0.3 },
  { ink: 'N', a: 0.3 },
  { ink: 'N', a: 0.25, pattern: { kind: 'stripesH', spacing: 16, width: 4 } },
];

interface Placed {
  rig: Rig;
  look: number;
}

function figure(
  look: number,
  seed: number,
  x: number,
  y: number,
  scale: number,
  facing: 1 | -1,
  name: string,
): Rig {
  const l = CAST[look];
  if (!l) throw new Error('席がない');
  const rig = createFigure(l, { seed: hash(seed, look), name });
  rig.set({ x, y, scaleX: scale, scaleY: scale });
  rig.facing = facing;
  return rig;
}

function giveItem(
  rig: Rig,
  look: number,
  seed: number,
  where: 'handL' | 'handR' | 'ground' = 'handR',
  dx = 0,
): void {
  const l = CAST[look];
  if (!l) return;
  const it = itemNode(l.item, seed);
  if (it) rig.socket(where).add(it).set({ x: dx });
}

/** 綱（2 点の間に垂れる）。 */
function rope(seed: number, a: [number, number], b: [number, number], sag: number): Shape {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2 + sag * 2;
  const d = `M ${a[0]} ${a[1] - 3} Q ${mx} ${my - 3} ${b[0]} ${b[1] - 3} L ${b[0]} ${b[1] + 4} Q ${mx} ${my + 4} ${a[0]} ${a[1] + 4} Z`;
  return new Shape(
    carve(d, seed, { amp: 0.8, step: 6 }),
    P([
      { ink: 'R', a: 0.55 },
      { ink: 'N', a: 0.45 },
    ]),
    'rope',
  );
}

/** 砂に立てた杭。 */
function post(seed: number, x: number, top: number, bottom: number): Shape {
  const d = `M ${x - 13} ${top} L ${x + 11} ${top - 4} L ${x + 15} ${bottom} L ${x - 15} ${bottom} Z`;
  return new Shape(carve(d, seed, { amp: 1.2 }), P(WOOD), 'post');
}

/** 洗濯ばさみ（額の上の桟に）。 */
function pin(seed: number, x: number): Shape {
  const s = new Shape(
    carve(roundRect(16, 40, 5, 0, 4), seed, { amp: 0.4, step: 3 }),
    P(
      [
        { ink: 'B', a: 0.7 },
        { ink: 'N', a: 0.25 },
      ],
      { base: 'over' },
    ),
    'pin',
  );
  s.set({ x, z: 4 });
  return s;
}

// ---------------------------------------------------------------------------
// 場面 1（B07）

export interface DayContext {
  seed: number;
  photos: {
    amara: CanvasImageSource | null;
    luca: CanvasImageSource | null;
    futa: CanvasImageSource | null;
  };
  place: PlaceState;
  texts: TextBlock[];
  /** 空の枠（押すと置く）の当たり判定のため */
  emptyFrame: { node: Node | null };
}

/** ふうたの姿：枠を胸に抱える → （置いたら）頭の上に掲げる。 */
function futaPose(place: PlaceState): (t: number) => Pose {
  const hold: Pose = {
    bones: {
      neck: -5,
      face: { y: 2, x: -4 },
      armL: { angle: 24, sy: 0.92 },
      armR: { angle: -24, sy: 0.92 },
      legL: -3,
      legR: 3,
    },
    order: { armL: 9, armR: 9 },
  };
  const look: Pose = {
    bones: { ...hold.bones, neck: 4, face: { y: -6, x: 0 } },
    order: { armL: 9, armR: 9 },
  };
  const up: Pose = {
    root: { y: -6 },
    bones: {
      body: { sy: 1.05, sx: 0.97 },
      neck: -4,
      face: { y: -9, x: 2 },
      armL: { angle: 156, sy: 1.08 },
      armR: { angle: -156, sy: 1.08 },
      legL: -4,
      legR: 4,
    },
  };
  return (t) => {
    const u = placeU(place, t);
    if (u < 0) return hold;
    if (u < PLACE.flyStart) return lerpPose(hold, look, ease.inOutSine(clamp01(u / 400)));
    if (u < PLACE.raiseStart) return look;
    const k = clamp01((u - PLACE.raiseStart) / (PLACE.raiseEnd - PLACE.raiseStart));
    const p = lerpPose(look, up, ease.outBack(1.4)(k));
    // 掲げたあと、小さく弾む
    const hop =
      u > PLACE.raiseEnd
        ? Math.max(0, Math.sin(((u - PLACE.raiseEnd) / 420) * Math.PI)) *
          (u < PLACE.raiseEnd + 840 ? 1 : 0)
        : 0;
    return { ...p, root: { y: (p.root?.y ?? 0) - 14 * hop } };
  };
}

/** まわりの反応（加算）：ふうたの方を見て、小さく弾む。 */
function reactLayer(
  place: PlaceState,
  toward: number,
  hop: number,
  delay: number,
): (t: number) => Pose {
  return (t) => {
    const u = placeU(place, t) - PLACE.reactStart - delay;
    if (u < 0) return {};
    const k = ease.outCubic(clamp01(u / 400));
    const h = u < 700 ? Math.sin(clamp01(u / 700) * Math.PI) : 0;
    return {
      root: { y: -hop * h },
      bones: { face: { x: toward * 9 * k }, neck: toward * 4 * k, armL: 10 * h, armR: -10 * h },
    };
  };
}

function page1(ctx: DayContext): Plane[] {
  const { seed, texts } = ctx;
  const s = seed * 1000 + 1;

  // 砂・木・岩（焼く）
  const mid = plane('p0:mid', 0.35, { cache: true });
  mid.add(
    new Shape(
      carve(
        svg(
          `M -120 1240 C 200 1200 500 1222 760 1262 C 900 1284 1040 1300 1200 1300 L 1200 2700 C 1000 2770 820 2710 640 2760 C 440 2810 220 2720 -120 2780 Z`,
        ),
        s + 1,
        { amp: 4, wave: 90 },
      ),
      P(SAND, { grain: 1.3, base: 'over' }),
      'sand',
    ),
  );
  mid.add(
    new Shape(
      carve(
        svg(
          `M -120 1240 C 200 1200 500 1222 760 1262 C 900 1284 1040 1300 1200 1300 L 1200 1350 C 1000 1340 860 1330 740 1310 C 480 1270 200 1258 -120 1290 Z`,
        ),
        s + 2,
        { amp: 3, wave: 60 },
      ),
      P([
        { ink: 'K', a: 0.3 },
        { ink: 'B', a: 0.16 },
      ]),
      'wet',
    ),
  );
  mid.add(rock(s + 3, 260, 150, ROCK)).set({ x: 990, y: 1350 });
  mid.add(rock(s + 4, 120, 70, ROCK)).set({ x: 850, y: 1340 });
  // 流木
  mid
    .add(
      new Shape(
        carve(svg('M -190 -14 C -120 -30 60 -26 190 -18 L 200 -4 C 80 6 -100 10 -196 6 Z'), s + 5, {
          amp: 2,
        }),
        P(WOOD),
        'driftwood',
      ),
    )
    .set({ x: 520, y: 1452, rotation: -0.05 });
  mid.add(palmTrunk(s + 6, [70, 1760], [250, 660], 120));
  // 手前の砂の小石
  (
    [
      [330, 1660, 14],
      [860, 1600, 10],
      [120, 1960, 12],
    ] as const
  ).forEach(([x, y, r], i) =>
    mid
      .add(
        new Shape(
          carve(ellipse(r, r * 0.6), s + 50 + i, { amp: 0.8, step: 3 }),
          P(ROCK),
          `pebble${i}`,
        ),
      )
      .set({ x, y }),
  );

  // 波打ち際（動く）
  const shore = plane('p0:shore', 0.37);
  shore.add(
    foam(
      s + 7,
      `M -120 1250 C 200 1210 500 1232 760 1272 C 900 1294 1040 1310 1200 1310 L 1200 1326 C 1040 1326 900 1310 760 1290 C 500 1250 200 1230 -120 1266 Z`,
      4200,
      6,
    ),
  );
  // 海の上のきらめき（紙の白）
  (
    [
      [420, 1040, 70],
      [640, 1110, 46],
      [880, 1010, 54],
    ] as const
  ).forEach(([x, y, w], i) => {
    const d = shore.add(
      new Shape(
        carve(roundRect(w, 7, 3), s + 60 + i, { amp: 0.5, step: 3 }),
        paperCut(),
        `glint${i}`,
      ),
    );
    d.set({ x, y });
    d.animate((n, t) => {
      n.opacity = 0.5 + 0.5 * Math.sin((t / 1300 + i * 0.37) * Math.PI * 2);
      n.x = x + 10 * Math.sin((t / 2900 + i) * Math.PI * 2);
    });
  });

  // 椰子の葉（揺れる。焼かない）
  const leaves = plane('p0:leaves', 0.4);
  leaves.isolate = true;
  leaves.add(
    palmCrown(s + 8, [250, 650], 1.25, [
      [-160, 270, 60],
      [-120, 240, -40],
      [-70, 220, -60],
      [-20, 260, 50],
      [20, 230, 90],
      [170, 200, 80],
      [130, 180, 70],
    ]),
  );

  // 枠（Amara は椰子の幹に吊るし、ルカは流木に立てかける）
  const frames = plane('p0:frames', 0.5);
  const fa = makeFrame({
    width: 330,
    height: 250,
    seed: s + 9,
    owner: 'Amara',
    image: ctx.photos.amara,
    anchor: 'top',
    name: 'frame-amara',
  });
  // 椰子の幹から杭へ渡した綱に、洗濯ばさみで吊るす
  frames.add(rope(s + 30, [150, 905], [1010, 865], 46));
  frames.add(post(s + 31, 1010, 860, 1330));
  fa.group.set({ x: 300, y: 930 });
  fa.group.data['rot0'] = 0.04;
  sway(fa.group, 0.018, 3700);
  frames.add(fa.group);
  const fl = makeFrame({
    width: 250,
    height: 300,
    seed: s + 11,
    owner: 'ルカ',
    image: ctx.photos.luca,
    anchor: 'top',
    name: 'frame-luca',
  });
  fl.group.set({ x: 790, y: 915 });
  fl.group.data['rot0'] = -0.05;
  sway(fl.group, 0.022, 4100, 0.3);
  frames.add(fl.group);
  fa.group.add(pin(s + 32, -60), pin(s + 33, 60));
  fl.group.add(pin(s + 34, -50), pin(s + 35, 50));
  if (fa.label) texts.push(fa.label);
  if (fl.label) texts.push(fl.label);
  // 要求の札（帯の右下から吊るす）
  const req = requestTag('B07', s + 12, texts);
  req.set({ x: 780, y: 400 });
  sway(req, 0.03, 3100);
  frames.add(req);

  // 人：奥（小。綱の写真の後ろ）・中・手前（大）の 3 つの組
  const backP = plane('p0:back', 0.45);
  const chars = plane('p0:chars', 0.6);
  // 奥：波打ち際で拾う Mateo、岩に座って海を見る Noor
  const mateo = figure(3, s, 560, 1330, 0.8, 1, 'mateo');
  mateo.play(POSES.pick, { at: 0 });
  giveItem(mateo, 3, s + 13, 'handR');
  const noor = figure(5, s, 975, 1322, 0.76, 1, 'noor');
  noor.play(POSES.seaGaze, { at: 0 });
  // 中：流木のそばで腹をおさえるルカ、手のひらの実を見るソヨン
  const luca = figure(1, s, 465, 1560, 1.22, 1, 'luca');
  luca.play(POSES.holdBelly, { at: 0 });
  giveItem(luca, 1, s + 15, 'ground', 110);
  const soyon = figure(4, s, 905, 1700, 1.3, -1, 'soyon');
  soyon.play(POSES.palm, { at: 0 });
  giveItem(soyon, 4, s + 18, 'handR');
  // 手前：椰子を指さす Amara、空の枠を抱えるふうた（押すと写真が入る）
  const amara = figure(0, s, 175, 1960, 1.66, -1, 'amara');
  amara.play(POSES.pointUp, { at: 0 });
  giveItem(amara, 0, s + 14, 'handL');
  const futa = figure(2, s, 660, 1930, 1.7, 1, 'futa');
  futa.play(poseFn(futaPose(ctx.place)), { at: 0 });
  // 自分の印：腰に結んだ札（腕を上げても顔の前に来ないように）
  futa
    .socket('lap')
    .add(selfMark(s + 16))
    .set({ x: 98, y: -14 });
  const ff = makeFrame({
    width: 230,
    height: 270,
    seed: s + 17,
    image: ctx.photos.futa,
    anchor: 'center',
    name: 'frame-futa',
  });
  const fScale = 1 / 1.7;
  ff.group.set({ scaleX: fScale, scaleY: fScale });
  futa.socket('lap').add(ff.group);
  ctx.emptyFrame.node = ff.group;
  animateFutaFrame(ff, ctx.place);

  const react: [Rig, number, number, number][] = [
    [amara, 1, 10, 0],
    [luca, 1, 0, 120],
    [soyon, -1, 12, 60],
    [mateo, 1, 6, 200],
    [noor, -1, 0, 260],
  ];
  for (const [rig, toward, hop, delay] of react) {
    // facing が -1 の人は左右が反転するので、向きを直す
    rig.setLayer('react', poseFn(reactLayer(ctx.place, toward * rig.facing, hop, delay)), {
      at: 0,
      mode: 'additive',
    });
  }
  backP.add(mateo, noor);
  chars.add(luca, soyon, amara, futa);

  // 語りの帯
  const bandP = plane('p0:band', 0.8, { cache: true });
  const b = band('B07', s + 19, texts);
  b.set({ x: 540, y: 200, rotation: -0.02 });
  bandP.add(b);

  // 手前（焼く）
  const front = plane('p0:front', 0.85, { cache: true });
  front.isolate = true;
  front.add(
    new Shape(
      carve(
        svg(
          'M -120 2000 C 80 1950 300 1955 470 1995 C 600 2025 700 2020 820 1985 C 950 1950 1100 1950 1200 1975 L 1200 2900 C 1000 2970 820 2910 640 2960 C 440 3010 220 2920 -120 2980 Z',
        ),
        s + 20,
        {
          amp: 3,
          wave: 80,
        },
      ),
      P(SAND_NEAR, { grain: 1.3, base: 'over' }),
      'near-sand',
    ),
  );
  front.add(bigLeaf(s + 21, 420, 110, GREEN)).set({ x: -60, y: 2210, rotation: -0.75 });
  front.add(bigLeaf(s + 22, 360, 90, GREEN_LIGHT)).set({ x: -40, y: 2140, rotation: -0.25 });
  front.add(bigLeaf(s + 23, 380, 100, GREEN)).set({ x: 1150, y: 2190, rotation: Math.PI + 0.55 });
  front
    .add(bigLeaf(s + 24, 300, 80, GREEN_LIGHT))
    .set({ x: 1140, y: 2100, rotation: Math.PI + 0.15 });
  front
    .add(
      new Shape(
        carve(svg('M 0 -24 C 24 -24 34 -4 30 14 L -30 14 C -34 -4 -24 -24 0 -24 Z'), s + 25, {
          amp: 0.8,
          step: 3,
        }),
        P([
          { ink: 'K' },
          { ink: 'R', a: 0.6, pattern: { kind: 'stripesV', spacing: 14, width: 5 } },
        ]),
        'shell',
      ),
    )
    .set({ x: 600, y: 2060, rotation: 0.3 });

  return [mid, shore, leaves, backP, frames, chars, bandP, front];
}

/** ふうたの枠：胸 → （写真が入る）→ 頭の上へ。写真は、切り出されて、空から枠へ入る。 */
function animateFutaFrame(f: Frame, place: PlaceState): void {
  const chest = { x: 0, y: 6 };
  const over = { x: 0, y: -290 };
  f.group.animate((n, t) => {
    const u = placeU(place, t);
    let k = 0;
    if (u >= PLACE.raiseStart)
      k = ease.outBack(1.2)(clamp01((u - PLACE.raiseStart) / (PLACE.raiseEnd - PLACE.raiseStart)));
    n.x = chest.x + (over.x - chest.x) * k;
    n.y = chest.y + (over.y - chest.y) * k;
    // 入った瞬間の、やわらかい伸び縮み
    const land = u - PLACE.flyEnd;
    const sq =
      land > 0 && land < 500 ? Math.sin((land / 500) * Math.PI) * Math.exp(-land / 300) : 0;
    const base = (n.data['base'] as number | undefined) ?? n.scaleX;
    n.data['base'] = base;
    n.scaleX = base * (1 + 0.08 * sq);
    n.scaleY = base * (1 - 0.06 * sq);
    n.rotation = -0.03 + 0.02 * Math.sin(t / 900);
  });
  const p = f.photo;
  const from = { x: 160, y: -640, rotation: 0.35, scale: 0.92 };
  p.animate((n, t) => {
    const u = placeU(place, t);
    const ph = n as typeof p;
    if (u < 0) {
      ph.visible = false;
      return;
    }
    ph.visible = true;
    const cy = (n.data['cy'] as number | undefined) ?? n.y;
    n.data['cy'] = cy;
    ph.cut = clamp01(u / PLACE.cutEnd);
    const fly = ease.inOutCubic(clamp01((u - PLACE.flyStart) / (PLACE.flyEnd - PLACE.flyStart)));
    const arc = -120 * Math.sin(Math.PI * fly);
    n.x = from.x * (1 - fly);
    n.y = (from.y + cy) * (1 - fly) + cy * fly + arc;
    n.rotation = from.rotation * (1 - fly) + 0.15 * Math.sin(Math.PI * fly) * (1 - fly);
    const sc = from.scale + (1 - from.scale) * fly;
    n.scaleX = sc;
    n.scaleY = sc;
    n.z = fly >= 1 ? 1 : 10;
  });
  f.blank.animate((n, t) => {
    n.visible = placeU(place, t) < PLACE.flyEnd;
  });
}

// ---------------------------------------------------------------------------
// 場面 2（B08）：寄って、向きを変える。六人は濡れて冷え、体を寄せあう

function page2(ctx: DayContext): Plane[] {
  const { seed, texts } = ctx;
  const s = seed * 1000 + 2;
  const mid = plane('p1:mid', 0.35, { cache: true });
  mid.add(
    new Shape(
      carve(
        svg(
          `M -120 1150 C 160 1180 420 1200 700 1180 C 900 1166 1060 1140 1200 1120 L 1200 2700 C 1000 2770 820 2710 640 2760 C 440 2810 220 2720 -120 2780 Z`,
        ),
        s + 1,
        { amp: 4, wave: 90 },
      ),
      P(SAND, { grain: 1.3, base: 'over' }),
      'sand',
    ),
  );
  mid.add(
    new Shape(
      carve(
        svg(
          `M -120 1150 C 160 1180 420 1200 700 1180 C 900 1166 1060 1140 1200 1120 L 1200 1170 C 1060 1190 900 1212 700 1226 C 420 1244 160 1226 -120 1200 Z`,
        ),
        s + 2,
        { amp: 3, wave: 60 },
      ),
      P([
        { ink: 'K', a: 0.3 },
        { ink: 'B', a: 0.16 },
      ]),
      'wet',
    ),
  );
  // 大きな岩（左）
  mid
    .add(
      rock(s + 3, 520, 330, [
        { ink: 'N', a: 0.3 },
        { ink: 'B', a: 0.26 },
        { ink: 'K', a: 0.3 },
      ]),
    )
    .set({ x: 150, y: 1540 });
  mid
    .add(
      rock(s + 4, 220, 140, [
        { ink: 'N', a: 0.36 },
        { ink: 'B', a: 0.36 },
        { ink: 'Y', a: 0.2 },
      ]),
    )
    .set({ x: 430, y: 1590 });

  const shore = plane('p1:shore', 0.37);
  shore.add(
    foam(
      s + 7,
      `M -120 1160 C 160 1190 420 1210 700 1190 C 900 1176 1060 1150 1200 1130 L 1200 1146 C 1060 1166 900 1194 700 1208 C 420 1226 160 1208 -120 1176 Z`,
      3900,
      6,
    ),
  );

  // 空の枠（岩に立てかける）と要求の札
  const frames = plane('p1:frames', 0.5);
  const fe = makeFrame({
    width: 270,
    height: 300,
    seed: s + 9,
    anchor: 'center',
    name: 'frame-empty',
  });
  fe.group.set({ x: 200, y: 1290, rotation: -0.09 });
  frames.add(fe.group);
  const req = requestTag('B08', s + 12, texts);
  req.set({ x: 230, y: 950, rotation: 0.04 });
  req.z = 5;
  req.data['rot0'] = 0.04;
  sway(req, 0.03, 3300);
  frames.add(req);

  // 人：寄りあって座る（奥に 3 人、手前に 3 人）
  const chars = plane('p1:chars', 0.6);
  const back: [number, number, number][] = [
    [3, 470, 1560],
    [0, 690, 1530],
    [5, 910, 1570],
  ];
  const fr: [number, number, number][] = [
    [1, 380, 1890],
    [2, 640, 1930],
    [4, 890, 1880],
  ];
  const all: Rig[] = [];
  back.forEach(([look, x, y], i) => {
    const r = figure(look, s, x, y, 1.5, i % 2 ? -1 : 1, `b${look}`);
    r.play(POSES.huddle, { at: 0 });
    r.timeOffset = 300 * i;
    all.push(r);
  });
  fr.forEach(([look, x, y], i) => {
    const r = figure(look, s, x, y, 1.86, i % 2 ? 1 : -1, `f${look}`);
    r.play(POSES.huddle, { at: 0 });
    r.timeOffset = 200 + 270 * i;
    if (look === 2) r.socket('handL').add(selfMark(s + 16));
    all.push(r);
  });
  // ふるえ（冷えて、小さく）
  for (const r of all) {
    r.setLayer(
      'shiver',
      poseFn((t) => {
        const k = Math.max(0, Math.sin(t / 900 + r.x)) ** 6;
        return { root: { x: 2.2 * k * Math.sin(t / 34) }, bones: {} };
      }),
      { at: 0, mode: 'additive' },
    );
  }
  for (const r of all) chars.add(r);
  // しずく（藍。髪から落ちる）
  all.forEach((r, i) => {
    const drop = chars.add(
      new Shape(
        carve(svg('M 0 -14 C 8 -2 9 6 0 10 C -9 6 -8 -2 0 -14 Z'), s + 70 + i, {
          amp: 0.3,
          step: 2,
        }),
        P([{ ink: 'B', a: 0.85 }]),
        `drop${i}`,
      ),
    );
    const x0 = r.x + (i % 2 ? 60 : -60) * r.scaleX;
    const y0 = r.y - 230 * r.scaleX;
    drop.animate((n, t) => {
      const u = ((t + i * 700) % 2600) / 2600;
      n.x = x0;
      n.y = y0 + u * 120 * r.scaleX;
      n.opacity = u < 0.8 ? 1 : (1 - u) / 0.2;
      n.scaleX = r.scaleX * 0.9;
      n.scaleY = r.scaleX * (0.9 + u * 0.3);
    });
  });

  const bandP = plane('p1:band', 0.8, { cache: true });
  const b = band('B08', s + 19, texts);
  b.set({ x: 420, y: 190, rotation: 0.018 });
  bandP.add(b);

  const front = plane('p1:front', 0.85, { cache: true });
  front.isolate = true;
  front.add(
    new Shape(
      carve(
        svg(
          'M -120 2020 C 120 1975 330 1985 520 2020 C 660 2045 800 2030 930 1995 C 1040 1970 1140 1975 1200 1990 L 1200 2900 C 1000 2970 820 2910 640 2960 C 440 3010 220 2920 -120 2980 Z',
        ),
        s + 20,
        {
          amp: 3,
          wave: 80,
        },
      ),
      P(SAND_NEAR, { grain: 1.3, base: 'over' }),
      'near-sand',
    ),
  );
  // 右上から垂れる椰子の葉
  front.add(bigLeaf(s + 21, 460, 100, GREEN)).set({ x: 1180, y: -150, rotation: Math.PI - 0.95 });
  front
    .add(bigLeaf(s + 22, 380, 80, GREEN_LIGHT))
    .set({ x: 1160, y: -60, rotation: Math.PI - 0.55 });
  front.add(bigLeaf(s + 23, 360, 100, GREEN)).set({ x: -60, y: 2230, rotation: -0.55 });
  front.add(rock(s + 24, 200, 110, ROCK)).set({ x: 1040, y: 2150 });

  return [mid, shore, frames, chars, bandP, front];
}

export function dayPages(ctx: DayContext): PageDef[] {
  return [
    { persist: DAY_PERSIST[0] as Record<string, Interpolatable>, build: () => page1(ctx) },
    { persist: DAY_PERSIST[1] as Record<string, Interpolatable>, build: () => page2(ctx) },
  ];
}

// ---------------------------------------------------------------------------
// 台本つきのめくり（demo=flick）。同じ t なら同じ絵になるよう、毎フレーム頭から流し直す

type Ev = { t: number; type: 'down' | 'move' | 'up'; y: number };

function drag(t0: number, y0: number, dy: number, ms: number, hold = 0): Ev[] {
  const ev: Ev[] = [{ t: t0, type: 'down', y: y0 }];
  const n = Math.max(2, Math.round(ms / 16));
  for (let k = 1; k <= n; k++) {
    const u = k / n;
    ev.push({ t: t0 + ms * u, type: 'move', y: y0 + dy * (1 - (1 - u) * (1 - u)) });
  }
  ev.push({ t: t0 + ms + hold, type: 'up', y: y0 + dy });
  return ev;
}

export const FLICK_PERIOD = 6500;
export const FLICK_SCRIPT: Ev[] = [
  ...drag(900, 1500, -480, 140), // 弾いて場面 2 へ
  ...drag(3900, 700, 480, 140), // 弾いて場面 1 へ戻る
];

export function replayFlick(pager: Pager, t: number): void {
  const tt = ((t % FLICK_PERIOD) + FLICK_PERIOD) % FLICK_PERIOD;
  pager.setProgress(0);
  for (const e of FLICK_SCRIPT) {
    if (e.t > tt) break;
    if (e.type === 'down') pager.pointerDown(e.y, e.t);
    else if (e.type === 'move') pager.pointerMove(e.y, e.t);
    else pager.pointerUp(e.t);
  }
  pager.update(tt);
}

/** 時刻で使う noise（未使用の警告よけに、ほかの場面から読む） */
export const dayNoise = noise1;
export type { InkName };
