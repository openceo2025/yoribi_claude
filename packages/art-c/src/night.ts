// 夜の焚火。暗い島の空き地の真ん中に火。世界は画面より広く、カメラが動く。
//
// 夜も刷りもので作る：昼と同じ刷り色で島を刷り、その上に「夜の版」（葡萄墨と藍）を乗算で重ねる。
// 夜の版は火のまわりだけ段々に抜けていて（切り紙の輪ではなく、版を彫り残した輪）、
// 火に近い所は朱と山吹のうすい版だけが残る。だから火のそばは昼の色に近い暖かさで、遠くは葡萄色の闇。
// 人は火の反対側を、葡萄墨の版で半分だけ刷り重ねる（平面の陰）。足もとから、火と反対へ影の版。

import {
  Camera,
  circle,
  Darkness,
  ease,
  ellipse,
  followPath,
  Group,
  hash,
  Light,
  LightField,
  material,
  pathBounds,
  Plane,
  poseClip,
  rng,
  roundRect,
  Shape,
  svg,
  TextBlock,
  YSortGroup,
  type DarknessStyle,
  type Material,
  type PaperPath,
  type Rig,
  type Stage,
} from '@yoribi/stage';
import { CAST, createFigure, POSES, selfMark, type PoseName } from './figure.ts';
import { INKS, paperCut, print, type InkLayer } from './inks.ts';
import { carve, lobed } from './shapes.ts';
import { NOTE_LINES, noteStyle } from './text.ts';

export type NightMode = 'still' | 'wide' | 'demo';

const WORLD = { x: 0, y: 0, width: 3000, height: 4400 };
const FIRE = { x: 1500, y: 2300 };
const LIGHT_R = 940;
const P = print;

// ---------------------------------------------------------------------------
// 夜の版（乗算）。外から内へ、段ごとの色（掛け合わせの結果を、乗算の色として持つ）

/** 段の色：外（光の届かない所）→ 内。値は乗算の色（白なら何も変えない）。 */
export const NIGHT_LEVELS = ['#4a3a54', '#8a5c6c', '#c4908c', '#f2cdb2'] as const;
/** 段の半径（光の半径に対する割合、外から内）。いちばん外の段の外側が NIGHT_LEVELS[0] */
const RADII = [1.0, 0.76, 0.54, 0.34];

function nightPlate(seed: number): DarknessStyle {
  const R = 100;
  const shapes = new Map<string, PaperPath>();
  const ring = (level: number, variant: number): PaperPath => {
    const key = `${level}:${variant}`;
    let p = shapes.get(key);
    if (!p) {
      p = carve(circle(R), hash(seed, level, variant), { amp: 2.6, wave: 34, step: 3 });
      shapes.set(key, p);
    }
    return p;
  };
  const toPath = (p: PaperPath, m: DOMMatrix) => {
    const out = new Path2D();
    const src = new Path2D();
    for (const c of p.contours) {
      src.moveTo(c[0] ?? 0, c[1] ?? 0);
      for (let i = 2; i < c.length; i += 2) src.lineTo(c[i] ?? 0, c[i + 1] ?? 0);
      src.closePath();
    }
    out.addPath(src, m);
    return out;
  };
  const paint = (
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    spots: readonly { x: number; y: number; radius: number; intensity: number }[],
    w: number,
    h: number,
    time: number,
  ) => {
    ctx.globalCompositeOperation = 'multiply';
    const s = spots[0];
    if (!s) {
      ctx.fillStyle = NIGHT_LEVELS[0];
      ctx.fillRect(0, 0, w, h);
      return;
    }
    // 版はゆっくり（なめらかに）呼吸する。形は 3 種を 2.5 秒ごとに入れ替える
    const variant = Math.floor(time / 2500) % 3;
    const rings = RADII.map((rr, level) => {
      const k = rr * s.radius * (0.9 + 0.1 * Math.min(1, s.intensity));
      const rot = rng(hash(seed, level, variant))() * 360;
      const m = new DOMMatrix()
        .translateSelf(s.x, s.y)
        .rotateSelf(rot)
        .scaleSelf(k / R, (k / R) * 0.82);
      return toPath(ring(level, variant), m);
    });
    for (let level = 0; level < RADII.length; level++) {
      const band = new Path2D();
      if (level === 0) band.rect(0, 0, w, h);
      else band.addPath(rings[level - 1] as Path2D);
      band.addPath(rings[level] as Path2D);
      ctx.fillStyle = NIGHT_LEVELS[level] ?? '#fff';
      ctx.fill(band, 'evenodd');
    }
  };
  return {
    drawDirect(ctx, spots, o) {
      if (spots.length > 1) return false;
      paint(ctx, spots, o.width, o.height, o.time);
      return true;
    },
    draw(g, spots, o) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, o.width, o.height);
      paint(g, spots, o.width, o.height, o.time);
    },
  };
}

// ---------------------------------------------------------------------------
// 人の陰：火の反対側の半分に、葡萄墨を薄く刷り重ねる

function shaded(m: Material, amount = 0.42): Material {
  return material((ctx, path, s) => {
    ctx.save();
    m.draw(ctx, path, s);
    ctx.restore();
    const l = s.light();
    if (!l) return;
    const [dx, dy] = s.worldVectorToLocal(-l.dirX, -l.dirY);
    const len = Math.hypot(dx, dy) || 1;
    const b = pathBounds(path);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    ctx.save();
    ctx.clip(s.path2d(path), 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha *= amount * Math.min(1, 0.4 + l.intensity);
    ctx.fillStyle = INKS.N;
    ctx.translate(cx + (dx / len) * b.width * 0.08, cy + (dy / len) * b.height * 0.08);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillRect(0, -2000, 2000, 4000);
    ctx.restore();
  }, m.pad ?? 0);
}

function nightFigure(
  look: number,
  seed: number,
  x: number,
  y: number,
  scale: number,
  name: string,
): Rig {
  const l = CAST[look];
  if (!l) throw new Error('席がない');
  const rig = createFigure(l, { seed: hash(seed, look), name });
  for (const part of ['body', 'head', 'hair', 'armL', 'armR', 'legL', 'legR']) {
    const p = rig.part(part);
    p.material = shaded(p.material);
  }
  rig.set({ x, y, scaleX: scale, scaleY: scale });
  return rig;
}

/** 足もとの影（火と反対へ伸びる、葡萄墨の版）。 */
function footShadow(seed: number, rig: Rig): Shape {
  const s = new Shape(
    carve(ellipse(70, 20, 60, 0), seed, { amp: 1.2 }),
    P([
      { ink: 'N', a: 0.55 },
      { ink: 'B', a: 0.3 },
    ]),
    `shadow-${rig.name}`,
  );
  s.data['sortOffset'] = -3;
  s.animate((n) => {
    const dx = rig.x - FIRE.x;
    const dy = rig.y - FIRE.y;
    const d = Math.hypot(dx, dy) || 1;
    n.x = rig.x;
    n.y = rig.y + 2;
    n.rotation = Math.atan2(dy * 0.7, dx);
    const k = rig.scaleX * (0.7 + Math.min(1, d / LIGHT_R) * 0.9);
    n.scaleX = k;
    n.scaleY = rig.scaleX;
  });
  return s;
}

// ---------------------------------------------------------------------------
// 島

const SAND: InkLayer[] = [
  { ink: 'Y', a: 0.5 },
  { ink: 'K', a: 0.3 },
];
const GRASS: InkLayer[] = [
  { ink: 'Y', a: 0.7 },
  { ink: 'B', a: 0.4 },
];
const GREEN: InkLayer[] = [
  { ink: 'B', a: 0.62 },
  { ink: 'Y', a: 0.95 },
];

function palm(seed: number, h: number, lean: number): Group {
  const g = new Group('palm');
  const tx = lean;
  const d = `M -22 0 Q ${tx * 0.5 - 16} ${-h * 0.5} ${tx - 12} ${-h} L ${tx + 12} ${-h} Q ${tx * 0.5 + 16} ${-h * 0.5} 22 0 Z`;
  g.add(
    new Shape(
      carve(d, seed, { amp: 1.6 }),
      P(
        [
          { ink: 'Y', a: 0.6 },
          { ink: 'R', a: 0.5 },
          { ink: 'N', a: 0.3 },
          { ink: 'N', a: 0.25, pattern: { kind: 'stripesH', spacing: 30, width: 8 } },
        ],
        { base: 'over' },
      ),
      'trunk',
    ),
  );
  const r = rng(seed);
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.55 + r.signed() * 0.1;
    const len = r.range(150, 210);
    const droop = r.range(20, 70) * (Math.abs(Math.cos(a)) + 0.3);
    const pts: string[] = [];
    const up: string[] = [];
    const dn: string[] = [];
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      const w = 34 * Math.sin(Math.PI * Math.min(1, u * 1.08)) * (1 - u * 0.3) * (k % 2 ? 0.55 : 1);
      up.push(`${(len * u).toFixed(1)} ${(droop * u * u - w).toFixed(1)}`);
      dn.push(`${(len * u).toFixed(1)} ${(droop * u * u + w * 0.8).toFixed(1)}`);
    }
    pts.push(...up, ...dn.reverse());
    g.add(
      new Shape(
        carve(`M ${pts.join(' L ')} Z`, seed + i * 3, { amp: 1, step: 4 }),
        P(GREEN, { base: 'over' }),
        `frond${i}`,
      ),
    ).set({ x: tx, y: -h, rotation: a });
  }
  return g;
}

function rockShape(seed: number, w: number, h: number): Shape {
  const d = `M ${-w / 2} 0 C ${-w / 2} ${-h * 0.6} ${-w * 0.25} ${-h} ${w * 0.05} ${-h} C ${w * 0.35} ${-h} ${w / 2} ${-h * 0.55} ${w / 2} 0 Z`;
  return new Shape(
    carve(d, seed, { amp: 2 }),
    P(
      [
        { ink: 'N', a: 0.4 },
        { ink: 'B', a: 0.3 },
        { ink: 'K', a: 0.3 },
      ],
      { base: 'over' },
    ),
    'rock',
  );
}

function buildGround(ground: Plane, seed: number): void {
  ground.cache = true;
  // 海（世界いっぱい）
  ground
    .add(
      new Shape(
        carve(roundRect(WORLD.width + 600, WORLD.height + 600), seed),
        P(
          [
            { ink: 'B', a: 0.6 },
            { ink: 'Y', a: 0.15 },
          ],
          { base: 'over', grain: 1.3 },
        ),
        'sea',
      ),
    )
    .set({ x: WORLD.width / 2, y: WORLD.height / 2 });
  // 島（浜）と、内側の草地
  ground
    .add(
      new Shape(
        carve(lobed(0, 0, 1260, 1720, 9, 0.06, 0.3), seed + 1, { amp: 8, wave: 160 }),
        P(SAND, { grain: 1.3 }),
        'island',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y });
  ground
    .add(
      new Shape(
        carve(lobed(0, 0, 1010, 1420, 8, 0.12, 1.2), seed + 2, { amp: 8, wave: 140 }),
        P(GRASS, { grain: 1.3 }),
        'grass',
      ),
    )
    .set({ x: FIRE.x - 30, y: FIRE.y - 80 });
  // 火のまわりの空き地（砂）
  ground
    .add(
      new Shape(
        carve(ellipse(520, 400), seed + 3, { amp: 6, wave: 90 }),
        P(SAND, { base: 'over' }),
        'clearing',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y + 60 });
  // 浜の白い波
  ground
    .add(
      new Shape(
        carve(lobed(0, 0, 1290, 1750, 9, 0.06, 0.3), seed + 4, { amp: 8, wave: 160 }),
        material((ctx, path, s) => {
          ctx.strokeStyle = '#f6ecd6';
          ctx.lineWidth = 14;
          ctx.setLineDash([60, 40, 20, 40]);
          ctx.stroke(s.path2d(path));
        }, 10),
        'surf',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y });
  // 草の点々（藍と山吹）
  const r = rng(seed + 9);
  for (let i = 0; i < 60; i++) {
    const a = r() * Math.PI * 2;
    const rr = 0.35 + r() * 0.6;
    const x = FIRE.x + Math.cos(a) * 980 * rr;
    const y = FIRE.y - 80 + Math.sin(a) * 1380 * rr;
    if (Math.hypot(x - FIRE.x, (y - FIRE.y) * 1.3) < 560) continue;
    ground
      .add(
        new Shape(
          carve(svg('M -18 0 L -6 -34 L 0 -6 L 8 -40 L 14 0 Z'), seed + 100 + i, {
            amp: 0.6,
            step: 3,
          }),
          P([
            { ink: 'B', a: 0.5 },
            { ink: 'Y', a: 0.8 },
          ]),
          `tuft${i}`,
        ),
      )
      .set({ x, y });
  }
}

function buildProps(world: YSortGroup, seed: number): void {
  const spots: [number, number, number, number][] = [
    [620, 1100, 420, -60],
    [2350, 1250, 460, 70],
    [500, 2700, 380, 40],
    [2560, 2500, 420, -50],
    [880, 3600, 400, 60],
    [2150, 3700, 440, -40],
    [1500, 850, 400, 30],
    [2000, 1650, 360, 50],
    [980, 1850, 340, -40],
  ];
  spots.forEach(([x, y, h, lean], i) => {
    const g = palm(seed + i * 31, h, lean);
    g.set({ x, y });
    g.cache = true;
    world.add(g);
  });
  const rocks: [number, number, number, number][] = [
    [1120, 2700, 160, 90],
    [2080, 2850, 220, 120],
    [760, 2150, 180, 100],
    [2200, 2100, 150, 80],
    [1500, 3300, 200, 100],
  ];
  rocks.forEach(([x, y, w, h], i) => {
    const g = new Group(`rock${i}`);
    g.add(rockShape(seed + 300 + i, w, h));
    g.set({ x, y });
    g.cache = true;
    world.add(g);
  });
}

function buildFire(world: YSortGroup, seed: number): Group {
  const fire = new Group('fire');
  fire.set({ x: FIRE.x, y: FIRE.y });
  // 石の輪
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    fire
      .add(
        new Shape(
          carve(ellipse(26, 17), seed + 200 + i, { amp: 1, step: 3 }),
          P(
            [
              { ink: 'N', a: 0.35 },
              { ink: 'K', a: 0.5 },
            ],
            { base: 'over' },
          ),
          `stone${i}`,
        ),
      )
      .set({ x: Math.cos(a) * 110, y: Math.sin(a) * 52 - 4, z: Math.sin(a) > 0 ? 3 : -1 });
  }
  const log = (rot: number, k: number) =>
    fire
      .add(
        new Shape(
          carve(roundRect(190, 32, 14), seed + 210 + k, { amp: 1 }),
          P(
            [
              { ink: 'R', a: 0.55 },
              { ink: 'N', a: 0.55 },
              { ink: 'Y', a: 0.4 },
            ],
            { base: 'over' },
          ),
          `log${k}`,
        ),
      )
      .set({ y: -10, rotation: rot, z: 0 });
  log(0.32, 1);
  log(-0.32, 2);
  const flame = (name: string, inks: InkLayer[], w: number, h: number, k: number, z: number) => {
    const d = `M 0 ${-h} C ${w * 0.35} ${-h * 0.6} ${w} ${-h * 0.35} ${w * 0.8} ${-h * 0.1} C ${w * 0.7} 0 ${w * 0.3} 6 0 6 C ${-w * 0.3} 6 ${-w * 0.7} 0 ${-w * 0.8} ${-h * 0.1} C ${-w} ${-h * 0.35} ${-w * 0.35} ${-h * 0.6} 0 ${-h} Z`;
    const f = fire.add(
      new Shape(carve(d, seed + k, { amp: 1.4, step: 4 }), P(inks, { base: 'over' }), name),
    );
    f.set({ y: -16, z });
    // なめらかに、やわらかく伸び縮みする炎
    f.animate((n, t) => {
      const a = t / 1000;
      n.scaleY = 1 + 0.12 * Math.sin(a * 5.1 + k) + 0.06 * Math.sin(a * 11.3 + k * 2);
      n.scaleX = 1 - 0.07 * Math.sin(a * 5.1 + k) + 0.03 * Math.sin(a * 8.7 + k);
      n.rotation = 0.06 * Math.sin(a * 3.3 + k * 1.7);
    });
    return f;
  };
  flame('flameOuter', [{ ink: 'R' }, { ink: 'Y', a: 0.5 }], 84, 230, 1, 1);
  flame('flameMid', [{ ink: 'Y' }, { ink: 'R', a: 0.35 }], 56, 165, 2, 2);
  flame('flameCore', [{ ink: 'Y', a: 0.45 }], 28, 92, 3, 2.5);
  // 火の粉（山吹の小さな点が、上へ）
  for (let i = 0; i < 7; i++) {
    const sp = fire.add(
      new Shape(
        carve(circle(6), seed + 220 + i, { amp: 0.3, step: 2 }),
        paperCut('#ffd27a'),
        `spark${i}`,
      ),
    );
    sp.z = 4;
    sp.animate((n, t) => {
      const u = ((t / 1000 + i * 0.37) % 1.6) / 1.6;
      n.x = Math.sin(i * 2.1 + u * 4) * 40 + (i - 3) * 10;
      n.y = -120 - u * 260;
      n.opacity = u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85;
      n.scaleX = n.scaleY = 1 - u * 0.6;
    });
  }
  world.add(fire);
  return fire;
}

// ---------------------------------------------------------------------------
// 台本：ふうたが歩いてきて、ソヨンの近くに座る

const SEATS: Record<string, [number, number]> = {
  amara: [1270, 2130],
  noor: [1730, 2120],
  luca: [1150, 2420],
  mateo: [1860, 2410],
  soyon: [1660, 2650],
  futa: [1340, 2660],
};
const WALK_FROM: [number, number] = [1080, 3300];
const WALK_START = 500;
const WALK_MS = 3000;
const ARRIVE = WALK_START + WALK_MS;
export const NIGHT_PERIOD = 8800;

function walkerAt(t: number): { x: number; y: number; walking: boolean } {
  const to = SEATS['futa'] as [number, number];
  if (t <= WALK_START) return { x: WALK_FROM[0], y: WALK_FROM[1], walking: false };
  if (t >= ARRIVE) return { x: to[0], y: to[1], walking: false };
  const u = (t - WALK_START) / WALK_MS;
  const e = ease.inOutSine(u);
  return {
    x: WALK_FROM[0] + (to[0] - WALK_FROM[0]) * e,
    y: WALK_FROM[1] + (to[1] - WALK_FROM[1]) * e,
    walking: true,
  };
}

/** 正面を向いたままの歩き（紙人形の流儀）：脚を交互に、体を上下に。 */
const walkClip = poseClip(
  [
    {
      t: 0,
      pose: {
        root: { y: 0 },
        bones: {
          legL: { angle: 14, sy: 0.85 },
          legR: { angle: -6 },
          armL: -12,
          armR: -14,
          body: 2,
        },
      },
      ease: ease.inOutSine,
    },
    {
      t: 260,
      pose: {
        root: { y: -10 },
        bones: { legL: 0, legR: 0, armL: 8, armR: -8, body: { sy: 1.03 } },
      },
      ease: ease.inOutSine,
    },
    {
      t: 520,
      pose: {
        root: { y: 0 },
        bones: { legL: { angle: 6 }, legR: { angle: -14, sy: 0.85 }, armL: 14, armR: 12, body: -2 },
      },
      ease: ease.inOutSine,
    },
    {
      t: 780,
      pose: {
        root: { y: -10 },
        bones: { legL: 0, legR: 0, armL: 8, armR: -8, body: { sy: 1.03 } },
      },
      ease: ease.inOutSine,
    },
    {
      t: 1040,
      pose: {
        root: { y: 0 },
        bones: {
          legL: { angle: 14, sy: 0.85 },
          legR: { angle: -6 },
          armL: -12,
          armR: -14,
          body: 2,
        },
      },
    },
  ],
  { loop: true },
);

// ---------------------------------------------------------------------------

function noteSlip(key: keyof typeof NOTE_LINES, seed: number, texts: TextBlock[]): Group {
  const g = new Group(`note-${key}`);
  const text = g.add(
    new TextBlock(NOTE_LINES[key], noteStyle, { anchorX: 0.5, anchorY: 0.5, name: 'note' }),
  );
  text.blend = 'multiply';
  texts.push(text);
  const m = text.measure();
  const w = m.boxWidth + 56;
  const h = m.height + 40;
  g.add(
    new Shape(
      carve(
        svg(
          `M ${-w / 2} ${-h / 2} L ${w / 2} ${-h / 2} L ${w / 2} ${h / 2} L 26 ${h / 2} L 0 ${h / 2 + 30} L -8 ${h / 2} L ${-w / 2} ${h / 2} Z`,
        ),
        seed,
        { amp: 1.4 },
      ),
      P([{ ink: 'Y', a: 0.22 }], { base: 'over' }),
      'slip',
    ),
  ).z = -1;
  return g;
}

export function buildNight(stage: Stage, seed: number, mode: NightMode): { texts: TextBlock[] } {
  const texts: TextBlock[] = [];
  const s = seed * 1000 + 7;
  stage.background = '#3b2f45';
  const ground = stage.scene.add(new Plane('night:ground', { depth: 0.2 }));
  const worldPlane = stage.scene.add(new Plane('night:world', { depth: 0.5 }));
  const top = stage.scene.add(new Plane('night:plate', { depth: 1 }));
  const notes = stage.scene.add(new Plane('night:notes', { depth: 1.1 }));
  const world = worldPlane.add(new YSortGroup('ysort'));
  buildGround(ground, s);
  buildProps(world, s);
  const fire = buildFire(world, s);

  // 座っている五人
  const sit = (look: number, key: string, pose: PoseName, scale = 1.05) => {
    const [x, y] = SEATS[key] as [number, number];
    const r = nightFigure(look, s, x, y, scale, key);
    r.play(POSES[pose], { at: 0 });
    // 火の方へ目を寄せる
    const toward = Math.sign(FIRE.x - x);
    r.setLayer(
      'look',
      { bones: { face: { x: toward * 10, y: y < FIRE.y ? 6 : -6 } } },
      { at: 0, mode: 'additive' },
    );
    world.add(r);
    world.add(footShadow(s + look, r));
    return r;
  };
  const amara = sit(0, 'amara', 'sit');
  sit(1, 'luca', 'sit');
  sit(3, 'mateo', 'sit');
  sit(4, 'soyon', 'sit');
  const noor = sit(5, 'noor', 'sit');

  // ふうた（歩いてきて座る。still と wide は、座ったあとの姿）
  const futa = nightFigure(2, s, 0, 0, 1.05, 'futa');
  futa.socket('handL').add(selfMark(s + 16));
  const sitPose = POSES.sit;
  futa.animate((n, t) => {
    const rig = n as Rig;
    const tt = mode === 'demo' ? ((t % NIGHT_PERIOD) + NIGHT_PERIOD) % NIGHT_PERIOD : NIGHT_PERIOD;
    const w = walkerAt(tt);
    const base = t - tt; // この周の始まり（姿の切り替えも時刻から）
    rig.play(POSES.stand, { at: base });
    if (tt >= WALK_START) rig.play(walkClip, { at: base + WALK_START, blend: 220 });
    if (tt >= ARRIVE) rig.play(sitPose, { at: base + ARRIVE, blend: 520 });
    n.x = w.x;
    n.y = w.y;
  });
  futa.setLayer('look', { bones: { face: { x: -8, y: -6 } } }, { at: 0, mode: 'additive' });
  world.add(futa);
  world.add(footShadow(s + 2, futa));

  // ひとことの紙切れ（夜の版の上に置く：読めるように）
  const na = noteSlip('amara', s + 400, texts);
  const nn = noteSlip('noor', s + 401, texts);
  notes.add(na, nn);
  const follow = (g: Group, host: Rig, dy: number, ph: number) =>
    g.animate((n, t) => {
      n.x = host.x + (host.x < FIRE.x ? -40 : 40);
      n.y = host.y - dy + 6 * Math.sin(t / 1100 + ph);
      n.rotation = 0.03 * Math.sin(t / 1700 + ph);
    });
  follow(na, amara, 400, 0);
  follow(nn, noor, 400, 1.3);

  // 光と夜の版
  const lights = new LightField([
    new Light({
      anchor: fire,
      y: -80,
      radius: LIGHT_R,
      color: '#ffb060',
      flicker: { amount: 0.08, speed: 4, seed },
    }),
  ]);
  stage.scene.lights = lights;
  top.add(new Darkness(lights, nightPlate(s + 3)));

  // カメラ
  const camera = new Camera({ world: WORLD });
  camera.add(ground, worldPlane, top, notes);
  if (mode === 'wide') {
    stage.onFrame = () => {
      const view = stage.visibleRect();
      camera.zoom = Math.max(view.width / WORLD.width, view.height / WORLD.height);
      camera.lookAt(WORLD.width / 2, WORLD.height / 2, view);
      camera.apply(view);
    };
  } else if (mode === 'still') {
    stage.onFrame = () => {
      const view = stage.visibleRect();
      camera.zoom = 1.12;
      camera.lookAt(FIRE.x, FIRE.y + 60, view);
      camera.apply(view);
    };
  } else {
    const ring: [number, number] = [FIRE.x, FIRE.y + 80];
    const target = (t: number): [number, number] => {
      const w = walkerAt(t);
      const k = ease.inOutSine(Math.min(1, Math.max(0, (t - ARRIVE) / 1400)));
      return [w.x + (ring[0] - w.x) * k, w.y - 150 + (ring[1] - (w.y - 150)) * k];
    };
    stage.onFrame = (t) => {
      const view = stage.visibleRect();
      const tt = ((t % NIGHT_PERIOD) + NIGHT_PERIOD) % NIGHT_PERIOD;
      camera.zoom = 1.12;
      followPath(camera, target, tt, view);
      camera.apply(view);
    };
  }
  return { texts };
}
