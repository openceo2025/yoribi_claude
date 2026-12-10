// 夜の焚火：暗い島の空き地。中央に切り紙の火。火の側だけ明るい紙を重ね、反対側に切り紙の影。
// 闇は焦げ茶と紫がかった紺（冷たい青や真っ黒にしない）。覆いは段のある切り紙の輪（暖かい段の色）。
//
// 台本：ふうたが北西から約 3 秒歩いて、ソヨンの近くに座る。カメラはそれを追い、座ったら火の輪へ。

import {
  Camera,
  cutPaper,
  Darkness,
  ease,
  followPath,
  formatColor,
  Group,
  hash,
  Light,
  LightField,
  paperRings,
  parseColor,
  Plane,
  polygon,
  rng,
  roundRect,
  Shape,
  TextBlock,
  YSortGroup,
  type Stage,
} from '@yoribi/stage';
import { makeFigure, member } from '../cast.ts';
import type { Figure, Paint } from '../figure.ts';
import { cut, fixedLight, ink, nightCut, pts, snip } from '../paper.ts';
import { NIGHT } from '../palette.ts';
import { poses, SNAP, walk } from '../poses.ts';
import { frond, rock } from '../props.ts';
import { styles, TEXT } from '../text.ts';

export const NIGHT_PERIOD = 8000;

const WORLD = { x: 0, y: 0, width: 2700, height: 3800 };
const FIRE = { x: 1350, y: 1850 };

/** 色を火の色へ寄せる（火の側の明るい紙） */
function warm(c: string, k = 0.5): string {
  const [r, g, b, a] = parseColor(c);
  const [wr, wg, wb] = parseColor('#ffc88a');
  return formatColor([r + (wr - r) * k, g + (wg - g) * k, b + (wb - b) * k, a]);
}
/** 色を夜の色へ沈める（光の届かない側） */
function dusk(c: string, k = 0.35): string {
  const [r, g, b, a] = parseColor(c);
  const [nr, ng, nb] = parseColor('#3a2230');
  return formatColor([r + (nr - r) * k, g + (ng - g) * k, b + (nb - b) * k, a]);
}

const nightPaint: Paint = (role, color) =>
  role === 'feature' || role === 'nose'
    ? ink(color)
    : nightCut(dusk(color, 0.45), { lit: warm(color, 0.28), reach: 9, mode: 'whole' });

// 歩く道（世界の座標）
const PATH: [number, number][] = [
  [820, 1230],
  [1050, 1420],
  [1420, 1500],
  [1690, 1680],
  [1590, 2020],
];
const SPEED = 0.36; // 単位/ms
const WALK_START = 500;
const SEGS = (() => {
  let t = WALK_START;
  return PATH.slice(1).map((b, i) => {
    const a = PATH[i] as [number, number];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const s = { a, b, t0: t, t1: t + len / SPEED };
    t = s.t1;
    return s;
  });
})();
export const ARRIVE = SEGS[SEGS.length - 1]?.t1 ?? 0;

function walkerAt(t: number): { x: number; y: number; dir: 1 | -1; walking: boolean } {
  const first = SEGS[0];
  const p0 = PATH[0] as [number, number];
  if (!first || t <= first.t0) return { x: p0[0], y: p0[1], dir: 1, walking: false };
  for (const s of SEGS) {
    if (t <= s.t1) {
      const u = (t - s.t0) / (s.t1 - s.t0);
      return {
        x: s.a[0] + (s.b[0] - s.a[0]) * u,
        y: s.a[1] + (s.b[1] - s.a[1]) * u,
        dir: s.b[0] >= s.a[0] - 1 ? 1 : -1,
        walking: true,
      };
    }
  }
  const last = PATH[PATH.length - 1] as [number, number];
  return { x: last[0], y: last[1], dir: -1, walking: false };
}

// ---------------------------------------------------------------------------

function island(ground: Plane, seed: number) {
  ground.cache = true;
  ground
    .add(
      new Shape(
        cutPaper(roundRect(WORLD.width + 5000, WORLD.height + 5000), { seed, jitter: 0 }),
        ink(NIGHT.sea),
      ),
    )
    .set({ x: WORLD.width / 2, y: WORLD.height / 2 });
  // 海の上の切り紙の波（少し明るい紺）
  const r = rng(hash(seed, 'waves'));
  for (let i = 0; i < 60; i++) {
    const x = r.range(0, WORLD.width);
    const y = r.range(0, WORLD.height);
    const ex = (x - FIRE.x) / 1300;
    const ey = (y - 1750) / 1650;
    if (ex * ex + ey * ey < 1.05) continue;
    ground
      .add(
        new Shape(
          cutPaper(polygon([-40, 8, -14, -8, 0, -2, 14, -8, 40, 8, 14, 0, 0, 6, -14, 0]), {
            seed: seed + i,
            jitter: 1,
          }),
          ink('#3c3a5a'),
        ),
      )
      .set({ x, y });
  }
  // 浜（島のふち）と、島の土
  ground
    .add(
      new Shape(
        snip(roundRect(2560, 3360, 1280), hash(seed, 'beach'), { step: 90, jitter: 30 }),
        ink('#6a4636'),
      ),
    )
    .set({ x: FIRE.x, y: 1750 });
  ground
    .add(
      new Shape(
        snip(roundRect(2360, 3080, 1180), hash(seed, 'land'), { step: 90, jitter: 30 }),
        ink(NIGHT.ground),
      ),
    )
    .set({ x: FIRE.x, y: 1700 });
  // 空き地（火のまわり）
  ground
    .add(
      new Shape(
        snip(roundRect(1000, 760, 380), hash(seed, 'clear'), { step: 60, jitter: 10 }),
        ink(NIGHT.clearing),
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y + 30 });
}

function trees(world: YSortGroup, seed: number) {
  const still = new LightField([
    new Light({ x: FIRE.x, y: FIRE.y - 60, radius: 1100, color: NIGHT.fire }),
  ]);
  const r = rng(hash(seed, 'trees'));
  let placed = 0;
  for (let i = 0; i < 500 && placed < 46; i++) {
    const x = r.range(200, WORLD.width - 200);
    const y = r.range(350, WORLD.height - 500);
    const ex = (x - FIRE.x) / 1080;
    const ey = (y - 1700) / 1420;
    if (ex * ex + ey * ey > 0.92) continue;
    if (Math.hypot(x - FIRE.x, (y - FIRE.y) * 1.25) < 640) continue;
    if (PATH.some(([px, py]) => Math.hypot(px - x, py - y) < 200)) continue;
    if (x > 820 && x < 1920 && y > 1250 && y < 3250) continue; // 火の輪と Noor の浜（画面の中心）
    placed++;
    const g = new Group(`tree${placed}`);
    const kind = r();
    if (kind < 0.5) {
      // 椰子：幹と、ぎざぎざの葉
      const h = r.range(300, 440);
      g.add(
        new Shape(
          snip(pts(-16, 0, 16, 0, 10, -h, -8, -h), hash(seed, 'tr', placed), { step: 40 }),
          nightCut('#4a2c22', { lit: '#a4643c', read: fixedLight, reach: 90 }),
        ),
      );
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k - 2) * 0.62 + r.signed() * 0.1;
        g.add(
          new Shape(
            frond(r.range(150, 200), 60, hash(seed, 'fr', placed, k), 0.5),
            nightCut('#26443c', { lit: '#5f7d4f', read: fixedLight, shadow: false }),
          ),
        ).set({ y: -h, rotation: a });
      }
    } else if (kind < 0.8) {
      const w = r.range(110, 200);
      g.add(
        new Shape(
          rock(w, w * 0.5, hash(seed, 'rk', placed)),
          nightCut('#3b2f3c', { lit: '#8a6458', read: fixedLight, reach: 90 }),
        ),
      );
    } else {
      // 草むら（ぎざぎざの三角）
      const w = r.range(70, 120);
      g.add(
        new Shape(
          cutPaper(
            polygon([
              -w,
              0,
              -w * 0.6,
              -w * 0.9,
              -w * 0.25,
              -w * 0.3,
              0,
              -w * 1.2,
              w * 0.3,
              -w * 0.35,
              w * 0.65,
              -w,
              w,
              0,
            ]),
            { seed: hash(seed, 'gr', placed), jitter: 2 },
          ),
          nightCut('#2f3f30', { lit: '#6c7a46', read: fixedLight, reach: 70 }),
        ),
      );
    }
    g.set({ x, y });
    g.data['light'] = still.sample(x, y, 0);
    g.cache = true;
    world.add(g);
  }
}

function fire(world: YSortGroup, seed: number): Group {
  const f = new Group('fire');
  f.set({ x: FIRE.x, y: FIRE.y });
  // 火のまわりの照り返し（地面の明るい切り紙）
  const glow = f.add(
    new Shape(
      snip(roundRect(420, 170, 85), hash(seed, 'glow'), { step: 40 }),
      ink('rgba(255, 176, 96, 0.28)'),
    ),
  );
  glow.set({ y: 6, z: -3 });
  // 石の輪
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    f.add(new Shape(rock(46, 24, hash(seed, 'st', i)), cut('#6b5148', { depth: 0.5 }))).set({
      x: Math.cos(a) * 120,
      y: Math.sin(a) * 46 + 10,
      z: Math.sin(a) > 0 ? 2 : -2,
    });
  }
  const log = (rot: number, k: number) =>
    f
      .add(
        new Shape(
          snip(roundRect(190, 30, 4), hash(seed, 'log', k), { step: 30 }),
          cut('#5a3626', { depth: 0.5 }),
        ),
      )
      .set({ rotation: rot, y: -6, z: -1 });
  log(0.4, 1);
  log(-0.4, 2);
  const flame = (name: string, color: string, w: number, h: number, k: number, z: number) => {
    const shape = cutPaper(
      polygon([
        0,
        -h,
        w * 0.32,
        -h * 0.62,
        w * 0.18,
        -h * 0.55,
        w * 0.62,
        -h * 0.3,
        w * 0.5,
        -h * 0.1,
        w * 0.3,
        0,
        -w * 0.3,
        0,
        -w * 0.55,
        -h * 0.12,
        -w * 0.62,
        -h * 0.4,
        -w * 0.25,
        -h * 0.5,
        -w * 0.38,
        -h * 0.72,
      ]),
      { seed: hash(seed, name), jitter: 2 },
    );
    const s = f.add(new Shape(shape, ink(color), name));
    s.set({ y: -10, z });
    s.frameRate = 12;
    s.animate((n, t) => {
      const q = rng(Math.floor(t / 83) * 31 + k);
      n.rotation = q.signed() * 0.09;
      n.scaleY = 0.9 + q() * 0.2;
      n.scaleX = 0.94 + q() * 0.1;
    });
  };
  flame('flameOuter', '#e2643e', 190, 300, 1, 0);
  flame('flameMid', '#f29a45', 130, 220, 2, 0.5);
  flame('flameInner', '#fcd98e', 66, 130, 3, 1);
  // 火の粉（小さな菱形が 2 コマ打ちで上る）
  for (let i = 0; i < 5; i++) {
    const sp = f.add(
      new Shape(
        cutPaper(polygon([0, -8, 6, 0, 0, 8, -6, 0]), { seed: i, jitter: 0 }),
        ink('#ffd48a'),
        `spark${i}`,
      ),
    );
    sp.z = 2;
    sp.frameRate = 12;
    sp.animate((n, t) => {
      const period = 1400 + i * 230;
      const u = ((t + i * 377) % period) / period;
      n.x = Math.sin(u * 7 + i) * 40 + (i - 2) * 22;
      n.y = -120 - u * 380;
      n.opacity = u < 0.85 ? 1 : 0;
    });
  }
  world.add(f);
  return f;
}

function note(text: string, seed: number, rot: number): Group {
  const g = new Group('note');
  const tb = g.add(
    new TextBlock(
      text,
      { ...styles.note, color: '#3a2418' },
      { width: 340, anchorX: 0.5, anchorY: 0.5 },
    ),
  );
  const m = tb.measure();
  const w = m.boxWidth + 56;
  const h = m.height + 44;
  g.add(
    new Shape(
      snip(
        pts(-w / 2, -h / 2, w / 2 - 18, -h / 2, w / 2, -h / 2 + 18, w / 2, h / 2, -w / 2, h / 2),
        seed,
        { step: 40 },
      ),
      cut('#f4dfbf'),
    ),
  ).set({ z: -1 });
  // 紙切れを留めた小さなテープ
  g.add(new Shape(snip(roundRect(70, 26), hash(seed, 't')), ink('rgba(246, 204, 140, 0.85)'))).set({
    y: -h / 2,
    rotation: 0.2,
  });
  g.rotation = rot;
  return g;
}

// ---------------------------------------------------------------------------

export interface NightScene {
  frame: (t: number) => void;
}

export function buildNight(stage: Stage, o: { wide: boolean }): NightScene {
  const seed = 77;
  const ground = stage.scene.add(new Plane('ground', { depth: 0.2 }));
  const worldPlane = stage.scene.add(new Plane('world', { depth: 0.5 }));
  const top = stage.scene.add(new Plane('darkness', { depth: 0.9 }));
  const notes = stage.scene.add(new Plane('notes', { depth: 1 }));
  const world = worldPlane.add(new YSortGroup('ysort'));

  island(ground, seed);
  trees(world, seed);
  const fireNode = fire(world, seed);

  // 地面に落ちる切り紙の影（火と反対側へ伸びる）。座っている人は動かないので一度だけ決める
  const groundShadow = (f: Figure) => {
    const dx = f.x - FIRE.x;
    const dy = f.y - FIRE.y;
    const d = Math.hypot(dx, dy) || 1;
    const len = 30 + Math.min(1, d / 1100) * 60;
    const sh = new Shape(
      snip(roundRect(230, 74, 30), hash(seed, 'gs', f.name), { step: 34 }),
      ink('rgba(22, 8, 14, 0.40)'),
    );
    sh.set({
      x: f.x + (dx / d) * len,
      y: f.y - 4 + (dy / d) * len * 0.5,
      rotation: Math.atan2(dy, dx) * 0.25,
    });
    sh.data['sortOffset'] = -400;
    world.add(sh);
  };
  const seat = (name: string, x: number, y: number, facing: 1 | -1, s = 1.0): Figure => {
    const f = makeFigure(member(name), { paint: nightPaint, suffix: '-n' });
    f.set({ x, y, scaleX: s, scaleY: s });
    f.facing = facing;
    f.play(poses.fireSit, { at: 0 });
    world.add(f);
    groundShadow(f);
    return f;
  };
  // Amara と ルカは隣どうし（火の左）
  const amara = seat('Amara', 1060, 1790, 1);
  amara.play(poses.fireSit, { at: 0 });
  const luca = seat('ルカ', 1120, 2030, 1);
  luca.play(poses.belly, { at: 0 });
  seat('Mateo', 1430, 1560, -1, 0.95);
  const soyeon = seat('ソヨン', 1730, 1800, -1);
  // Noor は浜の近くに一人
  const noor = seat('Noor', 1720, 2580, -1, 0.95);
  noor.play(poses.seaward, { at: 0 });
  void soyeon;

  // ふうた：歩いて、ソヨンの近くに座る
  const futa = makeFigure(member('ふうた'), {
    paint: nightPaint,
    suffix: '-n',
    backing: '#e9cfa8',
  });
  futa.animate((n, t) => {
    const f = n as Figure;
    f.play(poses.hold, { at: 0 });
    if (t >= WALK_START) f.play(walk, { at: WALK_START, blend: 160 });
    if (t >= ARRIVE) f.play(poses.fireSit, { at: ARRIVE, blend: 380, ease: SNAP });
    const w = walkerAt(t);
    n.x = w.x;
    n.y = w.y;
    f.facing = w.walking ? w.dir : -1;
  });
  world.add(futa);

  // ひとことの紙切れ（頭の上。闇の上の層に置いて読めるように）
  const noteA = notes.add(note(TEXT.notes.amara, hash(seed, 'nA'), -0.05));
  const noteN = notes.add(note(TEXT.notes.noor, hash(seed, 'nN'), 0.04));
  const anchorNote = (n: Group, f: Figure, dy: number, phase: number, ox = 10) =>
    n.animate((node, t) => {
      node.x = f.x + ox;
      node.y = f.y - dy + Math.round(Math.sin(t / 700 + phase)) * 4;
    });
  anchorNote(noteA, amara, 470, 0);
  anchorNote(noteN, noor, 440, 2, -90);
  noteA.frameRate = 12;
  noteN.frameRate = 12;

  // 光と闇
  const lights = new LightField([
    new Light({
      anchor: fireNode,
      y: -80,
      radius: 1320,
      color: NIGHT.fire,
      flicker: { amount: 0.08, speed: 5, seed },
    }),
  ]);
  stage.scene.lights = lights;
  top.add(
    new Darkness(
      lights,
      paperRings({ steps: 3, color: NIGHT.dark, levels: NIGHT.levels, seed: seed + 3, boil: 4 }),
    ),
  );

  const camera = new Camera({ world: WORLD, zoom: o.wide ? 0.36 : 1, stiffness: 3.4 });
  camera.add(ground, worldPlane, top, notes);
  const ring: [number, number] = [FIRE.x, 2060];
  const target = (t: number): [number, number] => {
    if (o.wide) return [FIRE.x, 1800];
    const w = walkerAt(t);
    const k = Math.min(1, Math.max(0, (t - ARRIVE) / 1300));
    const u = ease.inOutSine(k);
    // 歩いている間も、火が画面の外に出ないよう、歩く人と火の輪の中ほどを見る
    const fx = w.x + (ring[0] - w.x) * 0.5;
    const fy = w.y - 150 + (ring[1] - (w.y - 150)) * 0.5;
    return [fx + (ring[0] - fx) * u, fy + (ring[1] - fy) * u];
  };
  const frame = (t: number) => {
    const view = stage.visibleRect();
    followPath(camera, target, t, view);
    camera.apply(view);
  };
  return { frame };
}
