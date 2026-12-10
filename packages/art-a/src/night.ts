// 夜：暗い島の空き地。真ん中に焚火。火の光は、ちぎった和紙を重ねた暖かい輪。
// 闇は冷たい青や真っ黒にしない（焦げ茶と、紫がかった深い紺）。
// 人は火の側だけ明るい紙が重なり、火と反対の地面に、ちぎった紙の影が落ちる。
//
// 台本：ふうたが北から 3 秒ほど歩いてきて、ソヨンの近くに座る。カメラはそれを追う。

import {
  Camera,
  Darkness,
  flat,
  followPath,
  Group,
  hash,
  Light,
  LightField,
  Plane,
  poseFn,
  rng,
  Shape,
  TextBlock,
  tornEdge,
  YSortGroup,
  type DarknessStyle,
  type DrawState,
  type LightSample,
  type LitSpot,
  type Material,
  type PaperPath,
  type Pose,
  type Rig,
  type Stage,
} from '@yoribi/stage';
import { CAST } from './cast.ts';
import { createFigure, POSES } from './figure.ts';
import { NIGHT } from './palette.ts';
import { blobUnion, fromPoints, frond, lumpy, oval, ribbon, type Pt } from './shapes.ts';
import { NOTES, STYLE } from './text.ts';
import { washi, type WashiOptions } from './washi.ts';

export interface NightOptions {
  seed: number;
  /** 島全体を引いて見せる（確認用） */
  wide: boolean;
  /** 台本を繰り返す（demo=night） */
  loop: boolean;
}

const WORLD = { x: 0, y: 0, width: 3240, height: 4400 };
const FIRE = { x: 1620, y: 2000 };
export const NIGHT_PERIOD = 9000;

// ---------------------------------------------------------------------------
// 光を読む紙

type ReadLight = (s: DrawState) => LightSample | null;
const liveLight: ReadLight = (s) => s.light();
/** 焼く物（木や岩）：親の Group の data.light に、揺らぎのない光を一度だけ置いておく */
const fixedLight: ReadLight = (s) => {
  let n = s.node.parent;
  while (n) {
    const l = n.data['light'] as LightSample | undefined;
    if (l) return l;
    n = n.parent;
  }
  return null;
};

function litWashi(read: ReadLight, color: string = NIGHT.lit) {
  return (o: WashiOptions): Material =>
    o.noRim ? washi(o) : washi({ ...o, lit: { color, read, strength: 0.8 } });
}

// ---------------------------------------------------------------------------
// 火の光の覆い：ちぎった和紙の輪を、暖かい色で重ねる

function tornGlow(seed: number): DarknessStyle {
  const R = 100;
  const levels = [
    // 輪の境目が人の上を横切らないよう、六人の席は 2 段目の中にそろえる
    { r: 1.0, color: 'rgba(84, 40, 40, 0.6)' },
    { r: 0.66, color: 'rgba(176, 86, 46, 0.3)' },
    { r: 0.22, color: 'rgba(255, 186, 104, 0.14)' },
  ];
  const dark = NIGHT.dark;
  const cache = new Map<string, { ring: PaperPath; rim: PaperPath }>();
  const shape = (level: number, variant: number) => {
    const key = `${level}:${variant}`;
    let v = cache.get(key);
    if (!v) {
      const base = oval(R, R * 0.86, 0, 0, 90);
      const s = hash(seed, level, variant);
      v = {
        ring: tornEdge(base, { seed: s, roughness: 3.4, offset: 0 }),
        rim: tornEdge(base, { seed: s + 1, roughness: 4.2, offset: 2.2 }),
      };
      cache.set(key, v);
    }
    return v;
  };
  const toPath = (p: PaperPath, m: DOMMatrix) => {
    const out = new Path2D();
    const inner = new Path2D();
    for (const c of p.contours) {
      inner.moveTo(c[0] as number, c[1] as number);
      for (let i = 2; i < c.length; i += 2) inner.lineTo(c[i] as number, c[i + 1] as number);
      inner.closePath();
    }
    out.addPath(inner, m);
    return out;
  };
  const paint = (
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    s: LitSpot | undefined,
    w: number,
    h: number,
    time: number,
  ) => {
    if (!s) {
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    // 3 コマ打ちで、輪の紙が置き直される
    const variant = Math.floor(time / 375) % 3;
    const rings = levels.map((l, i) => {
      const k = (l.r * s.radius * (0.92 + 0.08 * s.intensity)) / R;
      const rot = rng(hash(seed, i, variant))() * Math.PI * 2;
      const m = new DOMMatrix()
        .translateSelf(s.x, s.y)
        .rotateSelf((rot * 180) / Math.PI)
        .scaleSelf(k, k);
      const sh = shape(i, variant);
      return { ring: toPath(sh.ring, m), rim: toPath(sh.rim, m) };
    });
    for (let i = -1; i < levels.length; i++) {
      const band = new Path2D();
      if (i < 0) band.rect(0, 0, w, h);
      else band.addPath((rings[i] as { ring: Path2D }).ring);
      if (i + 1 < levels.length) band.addPath((rings[i + 1] as { rim: Path2D }).rim);
      ctx.fillStyle = i < 0 ? dark : (levels[i] as { color: string }).color;
      ctx.fill(band, 'evenodd');
      // 輪の縁：火の色をした繊維（ちぎった紙の縁）
      if (i + 1 < levels.length) {
        const r = rings[i + 1] as { ring: Path2D; rim: Path2D };
        const edge = new Path2D();
        edge.addPath(r.rim);
        edge.addPath(r.ring);
        ctx.fillStyle = i < 0 ? 'rgba(120, 60, 50, 0.55)' : 'rgba(255, 190, 120, 0.22)';
        ctx.fill(edge, 'evenodd');
      }
    }
  };
  return {
    drawDirect(ctx, spots, c) {
      if (spots.length > 1) return false;
      paint(ctx, spots[0], c.width, c.height, c.time);
      return true;
    },
    draw(g, spots, c) {
      paint(g, spots[0], c.width, c.height, c.time);
    },
  };
}

// ---------------------------------------------------------------------------
// 島

function buildIsland(ground: Plane, world: YSortGroup, seed: number) {
  ground.cache = true;
  ground
    .add(
      new Shape(
        fromPoints([
          [-3000, -3000],
          [WORLD.width + 3000, -3000],
          [WORLD.width + 3000, WORLD.height + 3000],
          [-3000, WORLD.height + 3000],
        ] as Pt[]),
        flat({ fill: NIGHT.sea }),
        'sea',
      ),
    )
    .set({ x: 0, y: 0 });
  // 遠い波（ちぎった細い帯）
  const r = rng(seed * 13 + 1);
  for (let i = 0; i < 26; i++) {
    const x = r.range(0, WORLD.width);
    const y = r.range(0, WORLD.height);
    const ex = (x - FIRE.x) / 1500;
    const ey = (y - FIRE.y - 150) / 2150;
    if (ex * ex + ey * ey < 1.1) continue;
    ground
      .add(
        new Shape(
          lumpy(r.range(80, 160), 9, seed + 300 + i, 0.05),
          washi({
            fill: NIGHT.seaLight,
            rough: 5,
            rim: 1.5,
            seed: seed + 300 + i,
            fiber: '#4d4a6c',
          }),
          `swell${i}`,
        ),
      )
      .set({ x, y });
  }
  // 浜（南が広い）
  ground
    .add(
      new Shape(
        lumpy(1420, 2080, seed + 2, 0.05),
        washi({ fill: NIGHT.sand, rough: 16, rim: 10, seed: seed + 2, fiber: '#8a7058' }),
        'beach',
      ),
    )
    .set({ x: FIRE.x + 20, y: FIRE.y + 260 });
  // 島の地面
  ground
    .add(
      new Shape(
        lumpy(1300, 1820, seed + 3, 0.06),
        washi({ fill: NIGHT.island, rough: 16, rim: 9, seed: seed + 3, fiber: '#6e5544' }),
        'island',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y - 60 });
  // 空き地（火のまわりの踏み固められた土）
  ground
    .add(
      new Shape(
        lumpy(560, 400, seed + 4, 0.08),
        washi({ fill: NIGHT.clearing, rough: 13, rim: 8, seed: seed + 4, fiber: '#8a6a50' }),
        'clearing',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y + 40 });

  // 木や岩（火のまわりと、歩く道は空ける）
  const still = new LightField([
    new Light({ x: FIRE.x, y: FIRE.y - 60, radius: 1150, color: NIGHT.fire }),
  ]);
  let placed = 0;
  for (let i = 0; i < 500 && placed < 46; i++) {
    const x = r.range(300, WORLD.width - 300);
    const y = r.range(300, WORLD.height - 500);
    const ex = (x - FIRE.x) / 1250;
    const ey = (y - FIRE.y + 60) / 1750;
    if (ex * ex + ey * ey > 0.92) continue;
    if (Math.hypot(x - FIRE.x, (y - FIRE.y) * 1.2) < 900) continue;
    if (Math.abs(x - (FIRE.x + 320)) < 220 && y < FIRE.y && y > FIRE.y - 1000) continue; // 歩く道
    if (x > FIRE.x - 500 && x < FIRE.x + 900 && y > FIRE.y && y < FIRE.y + 1500) continue; // Noor の浜
    placed++;
    const g = new Group(`thing${placed}`);
    const kind = r();
    const sd = seed + placed * 17;
    const lit = litWashi(fixedLight, '#d9925a');
    if (kind < 0.42) {
      // 椰子：曲がった幹と、垂れた葉
      const h = r.range(380, 560);
      const lean = r.signed() * 90;
      g.add(
        new Shape(
          ribbon(
            [
              [0, 0],
              [lean * 0.3, -h * 0.4],
              [lean, -h],
            ],
            (u) => 44 - 18 * u,
          ),
          lit({ fill: NIGHT.palmTrunk, rough: 6, rim: 3, seed: sd, fiber: '#5a4438' }),
          'trunk',
        ),
      );
      const crown = new Group('crown');
      crown.set({ x: lean, y: -h });
      [-150, -100, -40, 20, 70, -200].forEach((a, k) => {
        crown.add(
          new Shape(
            frond(r.range(170, 240), 34, (a * Math.PI) / 180, 0.5, sd + k, 6),
            lit({ fill: NIGHT.palmFrond, rough: 5, rim: 2.5, seed: sd + k, fiber: '#46523f' }),
            `frond${k}`,
          ),
        );
      });
      g.add(crown);
    } else if (kind < 0.75) {
      const w = r.range(70, 150);
      g.add(
        new Shape(
          lumpy(w, w * 0.6, sd, 0.12, 0, -w * 0.45),
          lit({ fill: NIGHT.rock, rough: 7, rim: 3, seed: sd, fiber: '#66585a' }),
          'rock',
        ),
      );
    } else {
      const w = r.range(70, 120);
      g.add(
        new Shape(
          blobUnion([
            { cx: 0, cy: -w * 0.4, rx: w, ry: w * 0.5 },
            { cx: -w * 0.4, cy: -w * 0.7, rx: w * 0.5, ry: w * 0.45 },
            { cx: w * 0.35, cy: -w * 0.75, rx: w * 0.5, ry: w * 0.45 },
          ]),
          lit({ fill: NIGHT.bush, rough: 6, rim: 3, seed: sd, fiber: '#4a5844' }),
          'bush',
        ),
      );
    }
    g.set({ x, y });
    g.data['light'] = still.sample(x, y - 80, 0);
    g.cache = true;
    world.add(g);
  }
}

// ---------------------------------------------------------------------------
// 火

function buildFire(world: YSortGroup, seed: number): Group {
  const fire = new Group('fire');
  fire.set({ x: FIRE.x, y: FIRE.y });
  // 火を囲む石
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    fire
      .add(
        new Shape(
          lumpy(26, 18, seed + 500 + i, 0.15),
          washi({
            fill: '#6a5552',
            rough: 4,
            rim: 2,
            seed: seed + 500 + i,
            lit: { color: '#ffc78a', read: liveLight },
          }),
          `stone${i}`,
        ),
      )
      .set({ x: Math.cos(a) * 92, y: Math.sin(a) * 40 - 4 });
  }
  const logM = (s: number) =>
    washi({
      fill: NIGHT.log,
      rough: 4,
      rim: 2.4,
      seed: s,
      fiber: '#8a5a3a',
      lit: { color: '#ffb470', read: liveLight },
    });
  fire
    .add(
      new Shape(
        ribbon(
          [
            [-80, 0],
            [80, 0],
          ],
          () => 30,
        ),
        logM(seed + 41),
        'log1',
      ),
    )
    .set({ rotation: 0.35, y: -12 });
  fire
    .add(
      new Shape(
        ribbon(
          [
            [-80, 0],
            [80, 0],
          ],
          () => 30,
        ),
        logM(seed + 42),
        'log2',
      ),
    )
    .set({ rotation: -0.35, y: -12 });
  const flame = (name: string, color: string, w: number, h: number, k: number) => {
    const path = fromPoints(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        const top = Math.sin(a) < 0;
        const y = top ? Math.sin(a) * h : Math.sin(a) * w * 0.55;
        const x = Math.cos(a) * w * (top ? 1 - 0.7 * Math.pow(-Math.sin(a), 1.6) : 1);
        return [x, y] as Pt;
      }),
    );
    const f = fire.add(
      new Shape(
        path,
        washi({ fill: color, rough: 5, rim: 3.5, seed: seed + k, fiber: '#ffe9b8', mottle: 0.6 }),
        name,
      ),
    );
    f.set({ y: -26 });
    f.frameRate = 8;
    f.animate((n, t) => {
      const q = rng(Math.floor(t / 125) * 13 + k);
      n.rotation = q.signed() * 0.1;
      n.scaleY = 0.86 + q() * 0.26;
      n.scaleX = 0.92 + q() * 0.14;
    });
    return f;
  };
  flame('flameOuter', NIGHT.flameOuter, 66, 190, 1);
  flame('flameMid', NIGHT.flameMid, 44, 138, 2);
  flame('flameInner', NIGHT.flameInner, 22, 76, 3);
  world.add(fire);
  return fire;
}

// ---------------------------------------------------------------------------
// 人

/** 火と反対側に落ちる、ちぎった紙の影 */
function shadowOf(seed: number, scale: number): Shape {
  const s = new Shape(
    lumpy(64 * scale, 22 * scale, seed, 0.08, 62 * scale, 0),
    washi({ fill: '#1c1018', noRim: true, rough: 5, mottle: 0, fibers: 0, seed }),
    'shadow',
  );
  s.opacity = 0.5;
  return s;
}

const SEATS: Record<string, { x: number; y: number; s: number }> = {
  Amara: { x: FIRE.x - 330, y: FIRE.y - 150, s: 1.15 },
  ルカ: { x: FIRE.x - 380, y: FIRE.y + 130, s: 1.15 },
  Mateo: { x: FIRE.x + 120, y: FIRE.y - 250, s: 1.05 },
  ソヨン: { x: FIRE.x + 360, y: FIRE.y + 40, s: 1.15 },
  ふうた: { x: FIRE.x + 230, y: FIRE.y + 250, s: 1.2 },
  Noor: { x: FIRE.x + 330, y: FIRE.y + 980, s: 1.05 },
};

const WALK: Pt[] = [
  [FIRE.x + 300, FIRE.y - 880],
  [FIRE.x + 520, FIRE.y - 420],
  [FIRE.x + 520, FIRE.y - 40],
  [SEATS['ふうた']?.x ?? 0, SEATS['ふうた']?.y ?? 0],
];
const WALK_START = 700;
const SPEED = 0.42; // 単位/ms

const SEGMENTS = (() => {
  let t = WALK_START;
  return WALK.slice(1).map((b, i) => {
    const a = WALK[i] as Pt;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const seg = { a, b, t0: t, t1: t + len / SPEED };
    t = seg.t1;
    return seg;
  });
})();
export const ARRIVE = SEGMENTS[SEGMENTS.length - 1]?.t1 ?? 0;

function walkerAt(t: number): { x: number; y: number; dx: number; walking: boolean } {
  const first = SEGMENTS[0];
  const w0 = WALK[0] as Pt;
  if (!first || t <= first.t0) return { x: w0[0], y: w0[1], dx: 0, walking: false };
  for (const s of SEGMENTS) {
    if (t <= s.t1) {
      const u = (t - s.t0) / (s.t1 - s.t0);
      return {
        x: s.a[0] + (s.b[0] - s.a[0]) * u,
        y: s.a[1] + (s.b[1] - s.a[1]) * u,
        dx: Math.sign(s.b[0] - s.a[0]),
        walking: true,
      };
    }
  }
  const last = WALK[WALK.length - 1] as Pt;
  return { x: last[0], y: last[1], dx: 0, walking: false };
}

/** 正面向きの歩き（3 コマ打ち）：脚を交互に振り、体を上下に */
const walkCycle = poseFn((t) => {
  const ph = (t / 520) * Math.PI * 2;
  const s = Math.sin(ph);
  return {
    root: { y: -Math.abs(Math.cos(ph)) * 8, angle: s * 3 },
    bones: {
      legL: s * 20,
      legR: s * 20,
      armL: -s * 18,
      armR: -s * 18,
      neck: -s * 3,
    },
  } as Pose;
}, 520);

function noteFor(text: string, seed: number): Group {
  const g = new Group(`note-${seed}`);
  const t = g.add(new TextBlock(text, STYLE.note, { width: 440, anchorX: 0.5, anchorY: 0.5 }));
  const m = t.measure();
  g.add(
    new Shape(
      lumpy(m.boxWidth / 2 + 40, m.height / 2 + 30, seed, 0.05),
      washi({ fill: '#f2e6cc', rough: 6, rim: 4, seed, fiber: '#fbf1dc' }),
      'note-paper',
    ),
  ).z = -1;
  return g;
}

// ---------------------------------------------------------------------------

export function createNight(stage: Stage, o: NightOptions): void {
  const seed = o.seed * 1000 + 7;
  const ground = stage.scene.add(new Plane('night-ground', { depth: 0.2 }));
  const worldPlane = stage.scene.add(new Plane('night-world', { depth: 0.5 }));
  const top = stage.scene.add(new Plane('night-dark', { depth: 1 }));
  const world = worldPlane.add(new YSortGroup('ysort'));

  buildIsland(ground, world, seed);
  const fire = buildFire(world, seed);

  const paper = litWashi(liveLight);
  const rigs = new Map<string, Rig>();
  CAST.forEach((look, i) => {
    const seat = SEATS[look.name] ?? { x: FIRE.x, y: FIRE.y, s: 1 };
    const rig = createFigure({ look, seed: hash(o.seed, look.name), name: look.name, paper });
    rig.set({ x: seat.x, y: seat.y, scaleX: seat.s, scaleY: seat.s });
    rig.timeOffset = i * 389;
    // 火の方を見る
    const lookX = Math.max(-9, Math.min(9, (FIRE.x - seat.x) / 40));
    const lookY = Math.max(-6, Math.min(6, (FIRE.y - seat.y) / 60));
    if (look.name === 'Noor') {
      rig.play(POSES.sit, { at: 0 });
      rig.setLayer('look', POSES.look(-4, 5), { at: 0 });
    } else if (look.name !== 'ふうた') {
      rig.play(POSES.sit, { at: 0 });
      rig.setLayer('look', POSES.look(lookX, lookY), { at: 0 });
    }
    // 影
    const sh = shadowOf(seed + 900 + i, seat.s);
    sh.data['sortOffset'] = -2;
    sh.animate((n) => {
      n.x = rig.x;
      n.y = rig.y + 2;
      n.rotation = Math.atan2(rig.y - FIRE.y, rig.x - FIRE.x) * 1;
      const d = Math.hypot(rig.x - FIRE.x, (rig.y - FIRE.y) * 1.2);
      n.opacity = Math.max(0, 0.55 - d / 2600);
      n.scaleX = 0.7 + Math.min(1.4, d / 700);
    });
    world.add(sh, rig);
    rigs.set(look.name, rig);
  });

  // ふうた：歩いてきて座る
  const futa = rigs.get('ふうた') as Rig;
  const script = (t: number) => (o.loop ? t % NIGHT_PERIOD : t + ARRIVE + 4000);
  futa.animate((n, tt) => {
    const rig = n as Rig;
    const t = script(tt - n.timeOffset);
    const base = tt - t; // 台本の 0 の、リグの時刻
    rig.play(POSES.stand, { at: base });
    if (t >= WALK_START) rig.play(walkCycle, { at: base + WALK_START, blend: 150 });
    if (t >= ARRIVE) rig.play(POSES.sit, { at: base + ARRIVE, blend: 420 });
    const w = walkerAt(t);
    n.x = w.x;
    n.y = w.y;
    const lx = w.walking ? w.dx * 8 : -8;
    rig.setLayer('look', POSES.look(lx, w.walking ? 3 : 2), { at: 0 });
  });

  // ひとこと
  const amara = rigs.get('Amara') as Rig;
  const noor = rigs.get('Noor') as Rig;
  const na = noteFor(NOTES.Amara, seed + 70);
  na.set({ x: amara.x + 40, y: amara.y - 470, rotation: -0.04 });
  na.data['sortOffset'] = 700;
  na.frameRate = 8;
  na.animate((n, t) => (n.y = amara.y - 470 + Math.sin(t / 900) * 5));
  const nn = noteFor(NOTES.Noor, seed + 71);
  nn.set({ x: noor.x - 30, y: noor.y - 440, rotation: 0.035 });
  nn.data['sortOffset'] = 700;
  nn.frameRate = 8;
  nn.animate((n, t) => (n.y = noor.y - 440 + Math.sin(t / 1000 + 1) * 5));
  world.add(na, nn);

  // 光
  const lights = new LightField([
    new Light({
      anchor: fire,
      y: -60,
      radius: 1150,
      color: NIGHT.fire,
      flicker: { amount: 0.08, speed: 4, seed },
    }),
  ]);
  stage.scene.lights = lights;
  top.add(new Darkness(lights, tornGlow(seed + 3)));

  const camera = new Camera({ world: WORLD, zoom: o.wide ? 0.33 : 1 });
  camera.add(ground, worldPlane, top);
  const rest: Pt = [FIRE.x, FIRE.y + 330];
  /** 台本の時刻 t でのカメラの狙い */
  const target = (t: number): [number, number] => {
    if (o.wide) return [WORLD.width / 2, WORLD.height / 2];
    const w = walkerAt(t);
    const k = Math.min(1, Math.max(0, (t - ARRIVE) / 1400));
    const u = k * k * (3 - 2 * k);
    const fx = w.x - 120;
    const fy = w.y + 120;
    return [fx + (rest[0] - fx) * u, fy + (rest[1] - fy) * u];
  };
  stage.onFrame = (tt) => {
    const view = stage.visibleRect();
    if (o.loop) {
      // 台本の頭から追い直す（seek しても、繰り返しても同じ絵）
      followPath(camera, target, tt % NIGHT_PERIOD, view);
    } else {
      const [x, y] = target(script(tt));
      camera.lookAt(x, y, view);
    }
    camera.apply(view);
  };
}
