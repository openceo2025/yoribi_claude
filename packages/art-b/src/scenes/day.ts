// 昼の 2 場面（B07・B08）とめくり。
//
// 残る層：空（色）、空の紙の目、太陽、遠い山、海と水平線。
// ページの層：浜（焼く）、波打ち際（動く）、椰子の幹と吊るした写真（焼く）、椰子の葉（動く）、
//            キャラと持つ板（動く）、語りの帯（焼く）、最前景（焼く）。

import {
  cutPaper,
  ease,
  Group,
  hash,
  material,
  Pager,
  Plane,
  polygon,
  roundRect,
  Shape,
  TextBlock,
  applyGrain,
  type Interpolatable,
  type Node,
  type PageDef,
  type Stage,
} from '@yoribi/stage';
import { makeFigure, member } from '../cast.ts';
import type { Figure } from '../figure.ts';
import { cut, cutFromData, ink, pts, snip } from '../paper.ts';
import { PAPER } from '../palette.ts';
import { hop, poses, SNAP, sit, stand } from '../poses.ts';
import {
  bigLeaf,
  Board,
  frond,
  palmTrunk,
  requestTag,
  rock,
  scissors,
  snapshot,
  string,
} from '../props.ts';
import { styles, TEXT, type BeatText } from '../text.ts';

export interface DayImages {
  amara: HTMLImageElement | null;
  luca: HTMLImageElement | null;
  futa: HTMLImageElement | null;
}

/** 写真を置く演出の状態。placedAt は演出を始めた時刻（ページの時刻、ms）。null なら置いていない */
export interface PlaceState {
  placedAt: number | null;
}

// ---------------------------------------------------------------------------
// 残る層

interface Persist {
  sky: { color: string };
  sun: { x: number; y: number; r: number; color: string; ray: string };
  far: { y: number };
  sea: { y: number };
  shore: { y: number };
}

const P1: Persist = {
  sky: { color: '#f6e2c6' },
  sun: { x: 320, y: 930, r: 78, color: '#e7845a', ray: '#f2b98a' },
  far: { y: 0 },
  sea: { y: 990 },
  shore: { y: 0 },
};
const P2: Persist = {
  sky: { color: '#f5ead2' },
  sun: { x: 840, y: 470, r: 104, color: '#e8a53e', ray: '#f4d293' },
  far: { y: 80 },
  sea: { y: 1070 },
  shore: { y: 72 },
};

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

function persistent(pager: Pager, stage: Stage) {
  const sky = new Plane('sky', { depth: 0, persist: 'sky' });
  sky.cache = true;
  const skyShape = sky.add(
    new Shape(
      cutPaper(roundRect(1400, 3000), { seed: 1, jitter: 0 }),
      cutFromData('c', { shadow: false }),
    ),
  );
  skyShape.set({ x: 540, y: 960 });
  pager.addPersistent(
    sky,
    onChange(skyShape, (v) => (skyShape.data['c'] = (v as Persist['sky']).color)),
  );
  // 空の紙の目（色とは別の 1 枚を焼いて乗算）
  const grain = stage.scene.add(new Plane('sky-grain', { depth: 0.01 }));
  grain.cache = true;
  grain.blend = 'multiply';
  grain
    .add(
      new Shape(
        cutPaper(roundRect(1400, 3000), { seed: 1, jitter: 0 }),
        material((ctx, path, s) => applyGrain(ctx, path, s, { amount: 0.32, size: 1.4 })),
      ),
    )
    .set({ x: 540, y: 960 });

  // 太陽：切り紙の光の輪（ぎざぎざの星）と円盤
  const sun = new Plane('sun', { depth: 0.04, persist: 'sun' });
  sun.cache = true;
  const sunG = sun.add(new Group('sun'));
  const rays: number[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = i % 2 === 0 ? 150 : 112;
    rays.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  const ray = sunG.add(
    new Shape(
      cutPaper(polygon(rays), { seed: 31, jitter: 3 }),
      cutFromData('c', { shadow: false }),
    ),
  );
  const disc = sunG.add(
    new Shape(snip(roundRect(200, 200, 100), 32, { step: 30 }), cutFromData('c')),
  );
  pager.addPersistent(
    sun,
    onChange(sunG, (v) => {
      const s = v as Persist['sun'];
      sunG.set({ x: s.x, y: s.y, scaleX: s.r / 100, scaleY: s.r / 100 });
      ray.data['c'] = s.ray;
      disc.data['c'] = s.color;
      ray.invalidate();
      disc.invalidate();
    }),
  );

  // 遠い山：薄い青緑の 2 枚（角のある稜線）
  const far = new Plane('far', { depth: 0.08, persist: 'far' });
  far.cache = true;
  const farG = far.add(new Group('ridges'));
  farG.add(
    new Shape(
      cutPaper(
        polygon([
          -200, 1100, -200, 900, 60, 850, 180, 930, 460, 940, 560, 850, 640, 880, 760, 820, 900,
          900, 1280, 900, 1280, 1100,
        ]),
        { seed: 41, jitter: 3 },
      ),
      cut('#b9d9c6', { depth: 0.6 }),
    ),
  );
  farG.add(
    new Shape(
      cutPaper(
        polygon([
          -200, 1100, -200, 960, 120, 950, 620, 955, 760, 880, 880, 850, 1000, 900, 1280, 880, 1280,
          1100,
        ]),
        { seed: 42, jitter: 3 },
      ),
      cut(PAPER.mint, { depth: 0.6 }),
    ),
  );
  pager.addPersistent(
    far,
    onChange(farG, (v) => farG.set({ y: (v as Persist['far']).y })),
  );

  // 海と水平線（下のはみ出しまで）
  const sea = new Plane('sea', { depth: 0.12, persist: 'sea' });
  sea.cache = true;
  const seaG = sea.add(new Group('sea'));
  seaG
    .add(
      new Shape(
        cutPaper(roundRect(1500, 1800), { seed: 51, jitter: 0 }),
        cut(PAPER.teal, { shadow: false }),
      ),
    )
    .set({ x: 540, y: 900 });
  seaG
    .add(new Shape(cutPaper(roundRect(1500, 22), { seed: 52, jitter: 1 }), ink('#5aa597')))
    .set({ x: 540, y: 14 });
  pager.addPersistent(
    sea,
    onChange(seaG, (v) => seaG.set({ y: (v as Persist['sea']).y })),
  );

  // 浜の砂（残る）：斜めの浜の線。めくりの間も残り、ページの小物だけが流れる
  const shore = new Plane('shore', { depth: 0.14, persist: 'shore' });
  shore.cache = true;
  const shoreG = shore.add(new Group('shore'));
  shoreG.add(
    new Shape(
      snip(pts(-120, 1175, 300, 1150, 700, 1112, 1200, 1085, 1200, 2400, -120, 2400), 61, {
        step: 60,
      }),
      cut(PAPER.sand, { grain: 0.25 }),
    ),
  );
  pager.addPersistent(
    shore,
    onChange(shoreG, (v) => shoreG.set({ y: (v as Persist['shore']).y })),
  );
}

// ---------------------------------------------------------------------------
// 共通の小物

function band(text: BeatText, seed: number, x: number, y: number, rot: number): Group {
  const g = new Group('band');
  const head = g.add(new TextBlock(text.heading, styles.title, { name: 'heading' }));
  const body = g.add(new TextBlock(text.narration, styles.narration, { name: 'narration' }));
  const hm = head.measure();
  const bm = body.measure();
  const padX = 48;
  const padY = 38;
  const w = Math.max(hm.boxWidth, bm.boxWidth) + padX * 2;
  const h = hm.height + 10 + bm.height + padY * 2;
  // 2 枚重ねの紙：下に珊瑚の紙を少しずらし、上に生成り
  g.add(new Shape(snip(roundRect(w, h), hash(seed, 'under'), { step: 46 }), cut(PAPER.coral))).set({
    x: w / 2 + 16,
    y: h / 2 + 14,
    rotation: 0.018,
    z: -2,
  });
  g.add(new Shape(snip(roundRect(w, h), hash(seed, 'top'), { step: 46 }), cut(PAPER.cream))).set({
    x: w / 2,
    y: h / 2,
    z: -1,
  });
  head.set({ x: padX, y: padY });
  body.set({ x: padX, y: padY + hm.height + 10 });
  g.set({ x, y, rotation: rot });
  return g;
}

/** 波打ち際の泡：生成りのぎざぎざの帯が、2 コマ打ちで寄せては返す */
function surf(plane: Plane, x0: number, y0: number, x1: number, y1: number, seed: number) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const zig: number[] = [];
  const n = 18;
  for (let i = 0; i <= n; i++) zig.push((i / n) * len - len / 2, i % 2 === 0 ? -10 : 6);
  zig.push(len / 2, 22, -len / 2, 22);
  const s = plane.add(
    new Shape(
      cutPaper(polygon(zig), { seed, jitter: 1.5 }),
      cut('#fbf1dc', { depth: 0.5 }),
      'surf',
    ),
  );
  const rot = Math.atan2(y1 - y0, x1 - x0);
  s.set({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, rotation: rot });
  s.frameRate = 12;
  s.animate((n2, t) => {
    // 寄せる → 少し行き過ぎて戻る → 返す（1 周 2.4 秒）
    const u = (t % 2400) / 2400;
    const k = u < 0.5 ? ease.outBack(1.6)(u * 2) : 1 - ease.inOutSine((u - 0.5) * 2);
    n2.x = (x0 + x1) / 2 + Math.sin(rot) * -k * 26;
    n2.y = (y0 + y1) / 2 - Math.cos(rot) * -k * 26 * -1;
  });
}

/** 海の上の小さな波の山（生成りの山形、2 コマ打ちで左右へ） */
function waveMarks(plane: Plane, marks: [number, number][], seed: number) {
  marks.forEach(([x, y], i) => {
    const s = plane.add(
      new Shape(
        cutPaper(polygon([-34, 8, -12, -8, 0, -2, 12, -8, 34, 8, 12, 0, 0, 6, -12, 0]), {
          seed: seed + i,
          jitter: 1,
        }),
        ink('#7fbcae'),
        `wave${i}`,
      ),
    );
    s.set({ x, y });
    s.frameRate = 12;
    s.animate((n, t) => {
      const u = ((t + i * 700) % 3000) / 3000;
      n.x = x + Math.round(Math.sin(u * Math.PI * 2) * 3) * 4;
    });
  });
}

/** 椰子の冠：葉が 2 コマ打ちで揺れる */
function crown(plane: Plane, x: number, y: number, seed: number) {
  const g = plane.add(new Group('crown'));
  g.set({ x, y });
  const leaves: [number, number, number, string][] = [
    [-2.7, 300, 0.25, '#2a7a70'],
    [-2.0, 260, 0.5, PAPER.teal],
    [-0.55, 320, 0.35, PAPER.teal],
    [0.05, 300, 0.45, '#2a7a70'],
    [-1.25, 240, 0.1, '#3c978b'],
    [-3.3, 250, 0.4, '#3c978b'],
    [0.7, 230, 0.6, PAPER.teal],
  ];
  leaves.forEach(([a, len, droop, color], i) => {
    const f = g.add(new Shape(frond(len, 92, hash(seed, i), droop), cut(color), `frond${i}`));
    f.rotation = a;
    f.frameRate = 12;
    f.animate((n, t) => {
      n.rotation = a + Math.sin(t / 900 + i * 1.3) * 0.035;
    });
  });
  // 実（角のある小さな玉）
  (
    [
      [-18, 14],
      [14, 20],
      [-2, 34],
    ] as const
  ).forEach(([cx, cy], i) => {
    g.add(
      new Shape(snip(roundRect(36, 36, 18), hash(seed, 'nut', i), { step: 14 }), cut('#7a4a2a')),
    ).set({ x: cx, y: cy, z: 5 });
  });
}

// ---------------------------------------------------------------------------
// 場面 1：「すぐ食べられるもの」

/** ふうたの板の、時刻 t（演出の始まりからの ms）での置き方 */
const LOWERED = { x: 912, y: 1085, rotation: 0.08 };
const RAISED = { x: 905, y: 930, rotation: -0.04 };
export const PLACE = {
  rise: 300,
  cutStart: 750,
  cutEnd: 1500,
  land: 2150,
  raise: 2350,
  react: 2600,
  /** 演出の長さ（このあと止まる） */
  end: 3400,
} as const;

function boardPlacement(dt: number | null) {
  if (dt === null || dt < PLACE.raise) return LOWERED;
  const u = Math.min(1, (dt - PLACE.raise) / 420);
  const k = ease.outBack(1.8)(u);
  return {
    x: LOWERED.x + (RAISED.x - LOWERED.x) * k,
    y: LOWERED.y + (RAISED.y - LOWERED.y) * k,
    rotation: LOWERED.rotation + (RAISED.rotation - LOWERED.rotation) * k,
  };
}

function day1(index: number, images: DayImages, place: PlaceState): Plane[] {
  const seed = 700 + index * 13;
  // 浜（焼く）
  const beach = new Plane(`p${index}:beach`, { depth: 0.3 });
  beach.cache = true;
  // 浜の線は斜め
  beach.add(
    new Shape(
      snip(
        pts(
          -120,
          1175,
          300,
          1150,
          700,
          1112,
          1200,
          1085,
          1200,
          1128,
          700,
          1158,
          300,
          1196,
          -120,
          1222,
        ),
        hash(seed, 'wet'),
        { step: 50 },
      ),
      cut('#d9ad73', { shadow: false }),
    ),
  );
  // Noor の岩（浅瀬の中）
  beach
    .add(new Shape(rock(190, 80, hash(seed, 'rockN')), cut(PAPER.navy)))
    .set({ x: 640, y: 1112 });
  beach.add(new Shape(rock(90, 40, hash(seed, 'rockN2')), cut('#3a4f6b'))).set({ x: 760, y: 1098 });

  const surfP = new Plane(`p${index}:surf`, { depth: 0.31 });
  surf(surfP, -60, 1160, 1140, 1078, hash(seed, 'surf'));
  waveMarks(
    surfP,
    [
      [180, 1040],
      [520, 1060],
      [720, 1020],
      [330, 1000],
    ],
    hash(seed, 'waves'),
  );

  // 椰子の幹と、吊るした写真（焼く）
  const palm = new Plane(`p${index}:palm`, { depth: 0.42 });
  palm.cache = true;
  palm.add(
    new Shape(
      palmTrunk([10, 1420], [130, 380], hash(seed, 'trunk'), PAPER.brick, 64, 34),
      cut('#b0703f'),
    ),
  );
  // 綱：椰子から右の棒へ、角ばってたるむ
  palm.add(
    new Shape(
      snip(pts(1032, 360, 1048, 360, 1052, 1150, 1030, 1150), hash(seed, 'pole')),
      cut('#8a5a34'),
    ),
  );
  palm.add(string(150, 430, 400, 470, hash(seed, 's1')));
  palm.add(string(400, 470, 700, 470, hash(seed, 's2')));
  palm.add(string(700, 470, 1040, 400, hash(seed, 's3')));
  const amaraBoard = palm.add(
    new Board({ w: 330, h: 260, color: PAPER.mustard, seed: hash(seed, 'bA'), name: 'Amara' }),
  );
  amaraBoard.set({ x: 262, y: 640, rotation: -0.04 });
  amaraBoard.empty.visible = false;
  amaraBoard.slot.add(snapshot(images.amara, 330, 260, hash(seed, 'phA'))).set({ rotation: 0.01 });
  const lucaBoard = palm.add(
    new Board({ w: 270, h: 330, color: PAPER.teal, seed: hash(seed, 'bL'), name: 'ルカ' }),
  );
  lucaBoard.set({ x: 615, y: 690, rotation: 0.035 });
  lucaBoard.empty.visible = false;
  lucaBoard.slot.add(snapshot(images.luca, 270, 330, hash(seed, 'phL'))).set({ rotation: -0.012 });

  const crownP = new Plane(`p${index}:crown`, { depth: 0.43 });
  crown(crownP, 140, 390, hash(seed, 'crown'));

  // キャラ
  const chars = new Plane(`p${index}:chars`, { depth: 0.6 });
  const dt = (t: number) => (place.placedAt === null ? null : t - place.placedAt);

  const noor = chars.add(makeFigure(member('Noor')));
  noor.set({ x: 655, y: 1105, scaleX: 0.5, scaleY: 0.5, z: 1 });
  noor.facing = -1;
  noor.play(poses.seaward, { at: 0 });

  const mateo = chars.add(makeFigure(member('Mateo')));
  mateo.set({ x: 430, y: 1185, scaleX: 0.66, scaleY: 0.66, z: 2 });
  mateo.facing = -1;
  mateo.play(poses.pick, { at: 0 });

  const amara = chars.add(makeFigure(member('Amara')));
  amara.set({ x: 230, y: 1500, scaleX: 0.95, scaleY: 0.95, z: 3 });
  amara.facing = -1;
  amara.play(poses.point, { at: 0 });

  const soyeon = chars.add(makeFigure(member('ソヨン')));
  soyeon.set({ x: 640, y: 1540, scaleX: 0.92, scaleY: 0.92, z: 4 });
  soyeon.facing = -1;
  soyeon.play(poses.palm, { at: 0 });
  // 手のひらの小さな実
  soyeon
    .hand('R')
    .add(
      new Shape(snip(roundRect(34, 34, 17), hash(seed, 'berry'), { step: 12 }), cut(PAPER.coral)),
    )
    .set({ x: -6, y: 6 });

  const luca = chars.add(makeFigure(member('ルカ')));
  luca.set({ x: 430, y: 1900, scaleX: 1.3, scaleY: 1.3, z: 6 });
  luca.play(poses.belly, { at: 0 });

  // ふうたと、ふうたの板（空の枠）
  const futaBoard = chars.add(
    new Board({ w: 280, h: 340, color: PAPER.coral, seed: hash(seed, 'bF'), stick: 420 }),
  );
  futaBoard.z = 4.5;
  const req = futaBoard.add(requestTag(TEXT.b07.request, hash(seed, 'req')));
  req.set({ x: 0, y: 30, rotation: -0.05, z: 1.5 });
  const futa = chars.add(makeFigure(member('ふうた')));
  futa.set({ x: 790, y: 1840, scaleX: 1.28, scaleY: 1.28, z: 5 });
  futa.play(poses.hold, { at: 0 });

  // 写真を置く演出
  // 板に収まった写真（置いたあと）と、飛んでいる間の写真（いちばん手前）
  const placedSnap = futaBoard.slot.add(snapshot(images.futa, 280, 340, hash(seed, 'phF')));
  const snap = snapshot(images.futa, 280, 340, hash(seed, 'phF'));
  chars.add(snap);
  snap.z = 8.5;
  const sc = scissors(hash(seed, 'sc'));
  chars.add(sc);
  sc.z = 9;
  const HOLD_AT = { x: 560, y: 1430, rotation: -0.08 };

  futaBoard.animate((n, t) => {
    const d = dt(t);
    const b = boardPlacement(d);
    n.set(b);
    const placed = d !== null && d >= PLACE.land;
    req.visible = !placed;
    placedSnap.visible = placed;
    // テープ：置いた瞬間にぱっと貼られる（少し行き過ぎて戻る）
    for (const tape of futaBoard.tapes) {
      const k = d === null ? 0 : Math.min(1, Math.max(0, (d - PLACE.land) / 180));
      const s = placed ? ease.outBack(2.5)(k) : 1;
      tape.scaleX = s;
      tape.scaleY = s;
      tape.opacity = placed ? 1 : 0.9;
    }
  });
  snap.frameRate = 12;
  snap.animate((n, t) => {
    const d = dt(t);
    if (d === null || d < PLACE.rise || d >= PLACE.land) {
      n.visible = false;
      return;
    }
    n.visible = true;
    const p = n as typeof snap;
    // 1) 下から上がってくる 2) はさみで切られる 3) 板の窓へ飛ぶ
    let world: { x: number; y: number; rotation: number; scale: number };
    if (d < PLACE.cutEnd) {
      const u = Math.min(1, (d - PLACE.rise) / 420);
      const k = ease.outBack(1.6)(u);
      world = {
        x: HOLD_AT.x,
        y: 2300 + (HOLD_AT.y - 2300) * k,
        rotation: HOLD_AT.rotation + (1 - k) * 0.4,
        scale: 1,
      };
      p.cut = Math.max(0, Math.min(1, (d - PLACE.cutStart) / (PLACE.cutEnd - PLACE.cutStart)));
    } else if (d < PLACE.land) {
      const u = (d - PLACE.cutEnd) / (PLACE.land - PLACE.cutEnd);
      const k = ease.outBack(1.4)(u);
      const b = boardPlacement(d);
      world = {
        x: HOLD_AT.x + (b.x - HOLD_AT.x) * k,
        y: HOLD_AT.y + (b.y - HOLD_AT.y) * k - Math.sin(Math.PI * Math.min(1, u)) * 220,
        rotation: HOLD_AT.rotation + (b.rotation - HOLD_AT.rotation) * k,
        scale: 1,
      };
      p.cut = 1;
    } else {
      return;
    }
    n.set({
      x: world.x,
      y: world.y,
      rotation: world.rotation,
      scaleX: world.scale,
      scaleY: world.scale,
    });
  });
  sc.frameRate = 12;
  sc.animate((n, t) => {
    const d = dt(t);
    const on = d !== null && d >= PLACE.cutStart - 120 && d < PLACE.cutEnd + 120;
    n.visible = on;
    if (!on || d === null) return;
    const u = Math.max(0, Math.min(1, (d - PLACE.cutStart) / (PLACE.cutEnd - PLACE.cutStart)));
    // 写真の縁をまわる（中心からの角度 u·2π の、縁の少し外）
    const a = -Math.PI / 2 + u * Math.PI * 2;
    const R = 196;
    const lx = Math.cos(a) * R * 0.86;
    const ly = Math.sin(a) * R;
    const c = Math.cos(HOLD_AT.rotation);
    const s = Math.sin(HOLD_AT.rotation);
    n.x = HOLD_AT.x + lx * c - ly * s;
    n.y = HOLD_AT.y + lx * s + ly * c;
    // 刃が開いて閉じる（2 コマ打ち）
    const open = Math.floor(d / 83) % 2 === 0 ? 1 : 0.35;
    n.rotation = a + Math.PI / 2;
    const [b0, b1] = n.children;
    if (b0 && b1) {
      b0.rotation = -0.3 * open;
      b1.rotation = 0.3 * open;
    }
    const [, , r0, r1] = n.children;
    if (r0 && r1) {
      r0.rotation = -0.3 * open;
      r1.rotation = 0.3 * open;
    }
  });

  // 姿の切り替え（時刻から決める）
  futa.animate((_n, t) => {
    const d = dt(t);
    const base = place.placedAt ?? 0;
    futa.play(poses.hold, { at: 0 });
    if (d !== null && d >= PLACE.rise)
      futa.play(poses.watch, { at: base + PLACE.rise, blend: 260, ease: SNAP });
    if (d !== null && d >= PLACE.raise)
      futa.play(poses.raise, { at: base + PLACE.raise, blend: 420, ease: SNAP });
  });
  const react = (
    f: Figure,
    from: ReturnType<typeof stand>,
    to: ReturnType<typeof stand>,
    delay: number,
    jump: boolean,
  ) => {
    f.animate((_n, t) => {
      const d = dt(t);
      const base = place.placedAt ?? 0;
      f.play(from, { at: 0 });
      f.setLayer('hop', null, { at: 0 });
      if (d !== null && d >= PLACE.react + delay) {
        f.play(to, { at: base + PLACE.react + delay, blend: 300, ease: SNAP });
        if (jump) f.setLayer('hop', hop, { at: base + PLACE.react + delay, mode: 'additive' });
      }
    });
  };
  react(luca, poses.belly, poses.bellyLook, 0, false);
  react(soyeon, poses.palm, poses.palmLook, 120, true);
  react(amara, poses.point, poses.pointLook, 220, true);
  react(mateo, poses.pick, poses.pickLook, 340, false);
  react(noor, poses.seaward, poses.seawardLook, 520, false);

  // 語りの帯（焼く）
  const bandP = new Plane(`p${index}:band`, { depth: 0.8 });
  bandP.cache = true;
  bandP.add(band(TEXT.b07, hash(seed, 'band'), 200, 40, -0.022));

  // 最前景（焼く）：手前の砂の縁、右下から入る大きな葉、左下の岩
  const front = new Plane(`p${index}:front`, { depth: 0.95 });
  front.cache = true;
  front.add(
    new Shape(
      snip(
        pts(-120, 2000, 400, 1975, 800, 1990, 1200, 1960, 1200, 2180, -120, 2180),
        hash(seed, 'lip'),
        { step: 60 },
      ),
      cut('#e3b77c', { grain: 0.2 }),
    ),
  );
  front
    .add(new Shape(bigLeaf(330, 130, hash(seed, 'leaf1')), cut('#2a7a70')))
    .set({ x: 1120, y: 2160, rotation: -2.1 });
  front
    .add(new Shape(bigLeaf(280, 110, hash(seed, 'leaf2')), cut(PAPER.teal)))
    .set({ x: 1130, y: 2080, rotation: -2.6 });
  front.add(new Shape(rock(260, 120, hash(seed, 'rockF')), cut('#a9472f'))).set({ x: 60, y: 2090 });
  void sit;
  return [beach, surfP, palm, crownP, chars, bandP, front];
}

// ---------------------------------------------------------------------------
// 場面 2：「温かいもの」（同じ浜に寄る。太陽は高い。六人は濡れて冷え、寄りそう）

function day2(index: number): Plane[] {
  const seed = 900 + index * 17;
  const beach = new Plane(`p${index}:beach`, { depth: 0.3 });
  beach.cache = true;
  beach.add(
    new Shape(
      snip(
        pts(
          -120,
          1250,
          400,
          1220,
          760,
          1180,
          1200,
          1150,
          1200,
          1196,
          760,
          1226,
          400,
          1268,
          -120,
          1298,
        ),
        hash(seed, 'wet'),
        { step: 50 },
      ),
      cut('#d9ad73', { shadow: false }),
    ),
  );
  // 流木（大きく、斜めに）
  beach
    .add(
      new Shape(
        snip(pts(-60, 1560, 520, 1470, 560, 1500, 540, 1530, -40, 1620), hash(seed, 'drift'), {
          step: 40,
        }),
        cut('#9c6a45'),
      ),
    )
    .set({});

  const surfP = new Plane(`p${index}:surf`, { depth: 0.31 });
  surf(surfP, -60, 1236, 1140, 1144, hash(seed, 'surf'));
  waveMarks(
    surfP,
    [
      [200, 1120],
      [640, 1110],
      [880, 1090],
    ],
    hash(seed, 'waves'),
  );

  // 空の板（必要 1 人）：砂に立てた棒の先
  const props = new Plane(`p${index}:props`, { depth: 0.45 });
  props.cache = true;
  const board = props.add(
    new Board({ w: 280, h: 340, color: PAPER.coral, seed: hash(seed, 'b'), stick: 300 }),
  );
  board.set({ x: 840, y: 960, rotation: 0.05 });
  board.add(requestTag(TEXT.b08.request, hash(seed, 'req'))).set({ y: 30, rotation: 0.04, z: 1.5 });

  // 六人：寄りそって、冷えて縮こまる（大きく）
  const chars = new Plane(`p${index}:chars`, { depth: 0.6 });
  const place: [string, number, number, number, 'sit' | 'stand', 1 | -1, number][] = [
    ['Noor', 440, 1540, 1.0, 'stand', 1, 1],
    ['Mateo', 190, 1630, 1.05, 'stand', 1, 2],
    ['Amara', 690, 1630, 1.1, 'stand', -1, 3],
    ['ソヨン', 910, 1770, 1.12, 'stand', -1, 4],
    ['ルカ', 280, 1940, 1.35, 'sit', 1, 6],
    ['ふうた', 620, 1990, 1.4, 'sit', -1, 7],
  ];
  place.forEach(([name, x, y, s, kind, facing, z], i) => {
    const f = chars.add(makeFigure(member(name)));
    f.set({ x, y, scaleX: s, scaleY: s, z });
    f.facing = facing;
    f.timeOffset = i * 337;
    f.play(kind === 'sit' ? poses.shiverSit : poses.shiverStand, { at: 0 });
    // 震え：2 コマ打ちで左右に 2 単位（ほんの少し）
    f.setLayer(
      'shiver',
      {
        poseAt: (t: number) => ({ root: { x: (Math.floor(t / 83) % 2 === 0 ? 1 : -1) * 2.2 } }),
        duration: 0,
      },
      { at: 0, mode: 'additive' },
    );
    // しずく（髪から落ちる）
    if (i % 2 === 0) drops(chars, f, hash(seed, 'drop', i), z);
  });

  const bandP = new Plane(`p${index}:band`, { depth: 0.8 });
  bandP.cache = true;
  bandP.add(band(TEXT.b08, hash(seed, 'band'), 50, 150, 0.02));

  const front = new Plane(`p${index}:front`, { depth: 0.95 });
  front.cache = true;
  front.add(
    new Shape(
      snip(pts(-120, 2040, 500, 2010, 1200, 2030, 1200, 2180, -120, 2180), hash(seed, 'lip'), {
        step: 60,
      }),
      cut('#e3b77c', { grain: 0.2 }),
    ),
  );
  front
    .add(new Shape(bigLeaf(440, 160, hash(seed, 'leaf1')), cut('#2a7a70')))
    .set({ x: -90, y: 2120, rotation: -0.55 });
  front
    .add(new Shape(bigLeaf(380, 140, hash(seed, 'leaf2')), cut(PAPER.teal)))
    .set({ x: -110, y: 1990, rotation: -0.2 });
  front
    .add(new Shape(rock(300, 130, hash(seed, 'rockF')), cut(PAPER.navy)))
    .set({ x: 1020, y: 2110 });
  return [beach, surfP, props, chars, bandP, front];
}

/** しずく：髪の横から、2 コマ打ちで落ちる */
function drops(plane: Plane, f: Figure, seed: number, z: number) {
  for (let k = 0; k < 2; k++) {
    const d = plane.add(
      new Shape(
        snip(pts(0, -16, 9, 2, 6, 10, -6, 10, -9, 2), hash(seed, k), { jitter: 0.5 }),
        ink('#5fb3c4'),
        `drop${k}`,
      ),
    );
    d.z = z + 0.5;
    d.frameRate = 12;
    const side = k === 0 ? -1 : 1;
    d.animate((n, t) => {
      const period = 1500 + k * 400;
      const u = ((t + (seed % 900)) % period) / period;
      const s = f.scaleX;
      n.x = f.x + side * 118 * s;
      n.y = f.y - 300 * s + u * 160 * s;
      n.opacity = u < 0.8 ? 1 : 0;
      n.scaleX = s;
      n.scaleY = s;
    });
  }
}

// ---------------------------------------------------------------------------

export interface DayScene {
  pager: Pager;
  place: PlaceState;
  /** 空の枠（ふうたの板）に当たるか（設計空間の点） */
  hitEmpty: (x: number, y: number) => boolean;
}

export function buildDay(stage: Stage, images: DayImages, place: PlaceState, start = 0): DayScene {
  const pages: PageDef[] = [
    {
      persist: P1 as unknown as Record<string, Interpolatable>,
      build: (i) => day1(i, images, place),
    },
    { persist: P2 as unknown as Record<string, Interpolatable>, build: (i) => day2(i) },
  ];
  const pager = new Pager(stage, { pages, canAdvance: () => true, start });
  persistent(pager, stage);
  const hitEmpty = (x: number, y: number) => {
    if (place.placedAt !== null) return false;
    const dx = x - LOWERED.x;
    const dy = y - LOWERED.y;
    return Math.abs(dx) < 200 && Math.abs(dy) < 230 && pager.progress < 0.05;
  };
  return { pager, place, hitEmpty };
}
