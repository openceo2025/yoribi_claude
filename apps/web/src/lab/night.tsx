// /lab/night … 夜の基礎（WP-02）。暗くて広い島を、カメラがキャラについて動く。火だけが明るい。
//
//   ?light=smooth|rings   暗さの覆い（なめらかな減衰／段のある切り紙の輪）。既定 rings
//   ?steps=2|3|4          輪の段の数（rings のとき）。既定 3
//   ?zoom=1               カメラのズーム
//   ?walk=0               歩く 1 体を止める（カメラは火を見る）
//   共通：t、freeze=1、seed、fps、debug、bench（labkit.ts）
//
// 台本：1 体が島の北から歩いてきて、火のそばに座る（約 6.5 秒）。カメラはそれを追う。
// 指やマウスで触れた所に、世界の座標の印を置く（画面 → 世界の変換の見本。歩く規則は WP-06）。
// 見本は無個性のまま。色・形は写さなくてよい。

import '@fontsource/zen-maru-gothic/500.css';
import { useEffect, useRef } from 'react';
import {
  Camera,
  circle,
  createSampleFigure,
  cutPaper,
  Darkness,
  ellipse,
  flat,
  followPath,
  Group,
  Light,
  LightField,
  loadFontFor,
  material,
  paperRings,
  pathBounds,
  Plane,
  polygon,
  rng,
  roundRect,
  SAMPLE_PALETTES,
  samplePoses,
  Shape,
  smoothDarkness,
  Stage,
  TextBlock,
  YSortGroup,
  withGrain,
  type DrawState,
  type LightSample,
  type Material,
  type Rig,
  type TextStyle,
} from '@yoribi/stage';
import { labNumber, labQuery, labStageOptions, runLab } from '../labkit.ts';

// 紙の質感を濃くした版（?paper=rich）：どの紙にも紙の目を乗算で重ねる。焼く（cache）効き目を測るため
let richPaper = false;
const tex = (m: Material): Material => (richPaper ? withGrain(m, { amount: 0.55 }) : m);

const WORLD = { x: 0, y: 0, width: 3240, height: 5760 };
const FIRE = { x: 1620, y: 2880 };
const SEA = '#1d2633';
const GROUND = '#4d5348';

const noteStyle: TextStyle = {
  family: 'Zen Maru Gothic',
  weight: 500,
  size: 30,
  lineHeight: 1.5,
  color: '#3d3a35',
  align: 'center',
};
const NOTE = 'ここは あたたかい';

// ---------------------------------------------------------------------------
// 光を読む素材（エンジンを変えずに、見本画面の中で書いたもの）

/** 素材が光を読む方法。既定は毎フレーム（揺らぎも入る）。焼く物は、作ったときに決めた光を読む */
type ReadLight = (s: DrawState) => LightSample | null;
const liveLight: ReadLight = (s) => s.light();
/** 焼く物（木や岩）の光：親の Group の data.light に、揺らぎのない光で一度だけ決めておく */
const fixedLight: ReadLight = (s) =>
  (s.node.parent?.data['light'] as LightSample | undefined) ?? null;

/** 火の側だけ明るい色で塗る（二色の切り替え：平らな紙のまま、光の側を一枚重ねる）。 */
function litPaper(fill: string, lit: string, read: ReadLight = liveLight): Material {
  return material((ctx, path, s) => {
    const p = s.path2d(path);
    ctx.fillStyle = fill;
    ctx.fill(p, 'evenodd');
    const l = read(s);
    if (!l || l.intensity <= 0.01) return;
    const [dx, dy] = s.worldVectorToLocal(l.dirX, l.dirY);
    const len = Math.hypot(dx, dy) || 1;
    // 形の中心を通り、光の向きに垂直な線で切って、光の側の半分に明るい紙を重ねる
    const b = pathBounds(path);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    const shift = Math.min(b.width, b.height) * 0.12;
    ctx.save();
    ctx.clip(p, 'evenodd');
    ctx.globalAlpha *= Math.min(0.85, l.intensity * 0.95);
    ctx.fillStyle = lit;
    ctx.translate(cx + (dx / len) * shift, cy + (dy / len) * shift);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillRect(0, -2000, 2000, 4000);
    ctx.restore();
  });
}

/** 火と反対側に切り紙の影を落とす（影は世界の向き。近いほど短く濃い）。 */
function castShadow(
  fill: string,
  lit: string,
  read: ReadLight = liveLight,
  shadow = 'rgba(10,12,20,0.55)',
): Material {
  const body = litPaper(fill, lit, read);
  return material((ctx, path, s) => {
    const l = read(s);
    if (l && l.intensity > 0.01) {
      const reach = 30 + 90 * Math.min(1, l.distance);
      const [dx, dy] = s.worldVectorToLocal(-l.dirX * reach, -l.dirY * reach * 0.5);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, l.intensity * 1.6);
      ctx.translate(dx, dy);
      ctx.fillStyle = shadow;
      ctx.fill(s.path2d(path), 'evenodd');
      ctx.restore();
    }
    body.draw(ctx, path, s);
  }, 120);
}

// ---------------------------------------------------------------------------
// 歩く 1 体の台本（時刻の関数）

const PATH: [number, number][] = [
  [900, 1650],
  [1320, 2180],
  [1080, 2620],
  [1250, 2960],
];
const SPEED = 0.25; // 単位/ms

const SEGMENTS = (() => {
  let t = 600; // 0.6 秒立ってから歩き出す
  return PATH.slice(1).map((b, i) => {
    const a = PATH[i] as [number, number];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const seg = { a, b, t0: t, t1: t + len / SPEED };
    t = seg.t1;
    return seg;
  });
})();
const ARRIVE = SEGMENTS[SEGMENTS.length - 1]?.t1 ?? 0;

function walkerAt(t: number): { x: number; y: number; dir: 1 | -1; walking: boolean } {
  const first = SEGMENTS[0];
  if (!first || t <= first.t0)
    return { x: PATH[0]?.[0] ?? 0, y: PATH[0]?.[1] ?? 0, dir: 1, walking: false };
  for (const s of SEGMENTS) {
    if (t <= s.t1) {
      const u = (t - s.t0) / (s.t1 - s.t0);
      return {
        x: s.a[0] + (s.b[0] - s.a[0]) * u,
        y: s.a[1] + (s.b[1] - s.a[1]) * u,
        dir: s.b[0] >= s.a[0] ? 1 : -1,
        walking: true,
      };
    }
  }
  const last = PATH[PATH.length - 1] as [number, number];
  return { x: last[0], y: last[1], dir: -1, walking: false };
}

// ---------------------------------------------------------------------------

function figureMaterial(role: string, color: string): Material {
  if (role === 'feature')
    return material((ctx, path, s) => {
      ctx.fillStyle = color;
      ctx.fill(s.path2d(path), 'evenodd');
    });
  return litPaper(color, '#e3b583');
}

function buildIsland(world: YSortGroup, ground: Plane, seed: number) {
  // 地面（海・島・火のまわり）は動かないので焼く。広い世界は、見えている所のまわりだけ焼かれる
  ground.cache = true;
  // 木や岩は焼くので、光は揺らぎのない火の光で一度だけ決める（揺らぎは人と覆いに残る）
  const still = new LightField([
    new Light({ x: FIRE.x, y: FIRE.y - 60, radius: 1050, color: '#ffb060' }),
  ]);
  // 海（世界いっぱい）と島
  ground
    .add(
      new Shape(
        cutPaper(roundRect(WORLD.width + 400, WORLD.height + 400), { seed, jitter: 0 }),
        tex(flat({ fill: SEA })),
        'sea',
      ),
    )
    .set({ x: WORLD.width / 2, y: WORLD.height / 2 });
  ground
    .add(
      new Shape(
        cutPaper(ellipse(1450, 2500), { seed: seed + 1, jitter: 40 }),
        tex(flat({ fill: GROUND })),
        'island',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y });
  ground
    .add(
      new Shape(
        cutPaper(ellipse(420, 300), { seed: seed + 2, jitter: 14 }),
        tex(flat({ fill: '#5d5a4b' })),
        'clearing',
      ),
    )
    .set({ x: FIRE.x, y: FIRE.y + 20 });

  // 木や岩の代わりの単純な形（火のまわりは空ける）
  const r = rng(seed * 31 + 5);
  let placed = 0;
  for (let i = 0; i < 400 && placed < 70; i++) {
    const x = r.range(300, WORLD.width - 300);
    const y = r.range(600, WORLD.height - 600);
    const ex = (x - FIRE.x) / 1350;
    const ey = (y - FIRE.y) / 2350;
    if (ex * ex + ey * ey > 0.9) continue; // 島の外
    if (Math.hypot(x - FIRE.x, (y - FIRE.y) * 1.3) < 560) continue; // 火のまわり
    if (PATH.some(([px, py]) => Math.hypot(px - x, py - y) < 180)) continue; // 歩く道
    placed++;
    const kind = r();
    const g = new Group(`thing${placed}`);
    if (kind < 0.45) {
      // 木：幹と、尖った紙の葉
      const h = r.range(260, 420);
      g.add(
        new Shape(
          cutPaper(roundRect(36, h * 0.45, 6, 0, -h * 0.22), { seed: seed + placed }),
          tex(castShadow('#3b342e', '#8a6a4a', fixedLight)),
          'trunk',
        ),
      );
      g.add(
        new Shape(
          cutPaper(polygon([0, -h, h * 0.33, -h * 0.35, -h * 0.33, -h * 0.35]), {
            seed: seed + placed * 3,
            jitter: 8,
          }),
          tex(castShadow('#33453d', '#6f8a5c', fixedLight)),
          'leaves',
        ),
      );
    } else if (kind < 0.8) {
      const w = r.range(90, 180);
      g.add(
        new Shape(
          cutPaper(ellipse(w, w * 0.62, 0, -w * 0.5), { seed: seed + placed * 7, jitter: 10 }),
          tex(castShadow('#575a5e', '#a59a86', fixedLight)),
          'rock',
        ),
      );
    } else {
      const w = r.range(60, 110);
      g.add(
        new Shape(
          cutPaper(ellipse(w, w * 0.5, 0, -w * 0.4), { seed: seed + placed * 11 }),
          tex(castShadow('#3f4d3c', '#7f9466', fixedLight)),
          'tuft',
        ),
      );
    }
    g.set({ x, y });
    g.data['light'] = still.sample(x, y, 0);
    g.cache = true;
    world.add(g);
  }
}

function buildFire(world: YSortGroup, seed: number): Group {
  const fire = new Group('fire');
  fire.set({ x: FIRE.x, y: FIRE.y });
  const logMat = material((ctx, path, s) => {
    ctx.fillStyle = '#4a3a2e';
    ctx.fill(s.path2d(path), 'evenodd');
  });
  fire
    .add(new Shape(cutPaper(roundRect(150, 26, 10), { seed: seed + 41 }), logMat, 'log1'))
    .set({ rotation: 0.35, y: -8 });
  fire
    .add(new Shape(cutPaper(roundRect(150, 26, 10), { seed: seed + 42 }), logMat, 'log2'))
    .set({ rotation: -0.35, y: -8 });
  const flame = (name: string, color: string, w: number, h: number, k: number) => {
    const f = fire.add(
      new Shape(
        cutPaper(
          `M 0 ${-h} C ${w * 0.5} ${-h * 0.55} ${w} ${-h * 0.15} 0 0 C ${-w} ${-h * 0.15} ${-w * 0.5} ${-h * 0.55} 0 ${-h} Z`,
          {
            seed: seed + k,
            jitter: 3,
          },
        ),
        material((ctx, path, s) => {
          ctx.fillStyle = color;
          ctx.fill(s.path2d(path), 'evenodd');
        }),
        name,
      ),
    );
    f.set({ y: -14 });
    // 紙の炎が、8fps のコマ打ちで揺れる
    f.frameRate = 8;
    f.animate((n, t) => {
      const q = rng(Math.floor(t / 125) * 13 + k);
      n.rotation = q.signed() * 0.12;
      n.scaleY = 0.88 + q() * 0.24;
      n.scaleX = 0.92 + q() * 0.14;
    });
    return f;
  };
  flame('flameOuter', '#e0703a', 70, 170, 1);
  flame('flameMid', '#f2a24a', 48, 125, 2);
  flame('flameInner', '#fbe0a0', 24, 70, 3);
  world.add(fire);
  return fire;
}

function seated(world: YSortGroup, seed: number): Rig[] {
  const rigs: Rig[] = [];
  const seats = [-150, -100, -30, 40, 110].map((deg) => (deg * Math.PI) / 180);
  seats.forEach((a, i) => {
    const rig = createSampleFigure({
      seed: seed * 101 + i,
      colors: SAMPLE_PALETTES[i % SAMPLE_PALETTES.length] ?? {},
      material: figureMaterial,
      name: `seat${i}`,
    });
    const x = FIRE.x + Math.cos(a) * 360;
    const y = FIRE.y + Math.sin(a) * 250;
    rig.set({ x, y, scaleX: 1.05, scaleY: 1.05 });
    rig.facing = x < FIRE.x ? 1 : -1;
    rig.timeOffset = i * 211;
    rig.play(samplePoses.sit, { at: 0 });
    world.add(rig);
    rigs.push(rig);
  });
  return rigs;
}

export default function NightLab() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    richPaper = q.params.get('paper') === 'rich';
    const seed = q.seed ?? 1;
    const lightKind = q.params.get('light') ?? 'rings';
    const steps = labNumber(q, 'steps', 3);
    const walk = q.params.get('walk') !== '0';

    const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#111318', background: SEA });
    const ground = stage.scene.add(new Plane('ground', { depth: 0.2 }));
    const worldPlane = stage.scene.add(new Plane('world', { depth: 0.5 }));
    const top = stage.scene.add(new Plane('darkness', { depth: 1 }));
    // ?cachewrong=1：わざと動くもの（光の覆い、光を読む人のいる層）を焼く。警告が出ることの確認用
    if (q.params.get('cachewrong') === '1') {
      top.cache = true;
      worldPlane.cache = true;
    }
    const world = worldPlane.add(new YSortGroup('ysort'));

    buildIsland(world, ground, seed);
    const fire = buildFire(world, seed);
    const sitters = seated(world, seed);

    // 歩く 1 体
    const walker = createSampleFigure({
      seed: seed * 101 + 9,
      colors: SAMPLE_PALETTES[5] ?? {},
      material: figureMaterial,
      name: 'walker',
    });
    walker.set({ scaleX: 1.05, scaleY: 1.05 });
    walker.animate((n, t) => {
      // 姿の切り替えも時刻から決める（seek しても同じ絵）。直前の姿 → いまの姿の順に play する
      const rig = n as Rig;
      rig.play(samplePoses.stand, { at: 0 });
      if (walk && t >= 600) rig.play(samplePoses.walk, { at: 600, blend: 200 });
      if (walk && t >= ARRIVE) rig.play(samplePoses.sit, { at: ARRIVE, blend: 450 });
      const w = walk ? walkerAt(t) : walkerAt(0);
      n.x = w.x;
      n.y = w.y;
      (n as Rig).facing = w.walking ? w.dir : -1;
    });
    world.add(walker);

    // ひとことの紙切れ（座っている 1 体の頭の上）
    const host = sitters[1] as Rig;
    const note = new Group('note');
    const text = note.add(
      new TextBlock(NOTE, noteStyle, { width: 300, anchorX: 0.5, anchorY: 0.5 }),
    );
    note
      .add(
        new Shape(
          cutPaper(roundRect(330, 84, 3), { seed: seed + 300, jitter: 2 }),
          material((ctx, path, s) => {
            ctx.fillStyle = '#ece6d8';
            ctx.fill(s.path2d(path), 'evenodd');
          }),
          'note-paper',
        ),
      )
      .set({ z: -1 });
    note.set({ x: host.x + 10, y: host.y - 330, rotation: -0.05 });
    note.data['sortOffset'] = 400; // 頭の上の紙は手前に
    note.animate((n, t) => (n.y = host.y - 330 + Math.sin(t / 900) * 6));
    world.add(note);

    // 光
    const lights = new LightField([
      new Light({
        anchor: fire,
        y: -60,
        radius: 1050,
        color: '#ffb060',
        flicker: { amount: 0.1, speed: 5, seed },
      }),
    ]);
    stage.scene.lights = lights;
    // 見本では外の暗さを少し浅くする（遠くを歩く 1 体の輪郭が分かるように）
    const dark = 'rgba(8, 10, 26, 0.84)';
    const style =
      lightKind === 'smooth'
        ? smoothDarkness({
            color: dark,
            resolution: labNumber(q, 'dres', 0.5),
            direct: q.params.get('ddirect') !== '0',
          })
        : paperRings({
            steps,
            seed: seed + 3,
            color: dark,
            direct: q.params.get('ddirect') !== '0',
          });
    top.add(new Darkness(lights, style));

    // 触れた所の印（画面 → 世界）
    const mark = worldPlane.add(
      new Shape(
        cutPaper(circle(26), { seed: 4 }),
        material((ctx, path, s) => {
          ctx.strokeStyle = 'rgba(255,240,210,0.9)';
          ctx.lineWidth = 6;
          ctx.stroke(s.path2d(path));
        }),
        'mark',
      ),
    );
    mark.visible = false;

    const camera = new Camera({ world: WORLD, zoom: labNumber(q, 'zoom', 1) });
    camera.add(ground, worldPlane, top);
    // カメラの対象：歩いている間はその 1 体。座ったら、1.2 秒かけて火の輪の真ん中へ移す
    const target = (t: number): [number, number] => {
      const ring: [number, number] = [FIRE.x, FIRE.y - 120];
      if (!walk) return ring;
      const w = walkerAt(t);
      const k = Math.min(1, Math.max(0, (t - ARRIVE) / 1200));
      const u = k * k * (3 - 2 * k);
      return [w.x + (ring[0] - w.x) * u, w.y - 120 + (ring[1] - (w.y - 120)) * u];
    };
    stage.onFrame = (t) => {
      const view = stage.visibleRect();
      followPath(camera, target, t, view);
      camera.apply(view);
    };

    const abort = new AbortController();
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        const r = canvas.getBoundingClientRect();
        const [dx, dy] = stage.toDesign(e.clientX - r.left, e.clientY - r.top);
        const [wx, wy] = camera.toWorld(dx, dy);
        mark.visible = true;
        mark.set({ x: wx, y: wy });
      },
      { signal: abort.signal },
    );

    (window as unknown as { __night: unknown }).__night = {
      camera: () => ({ x: camera.x, y: camera.y, zoom: camera.zoom }),
      walker: () => ({ x: walker.x, y: walker.y }),
    };

    const stop = runLab(stage, q, {
      before: Promise.all([text.whenReady(), loadFontFor(noteStyle, NOTE)]),
      report: () => ({ light: lightKind }),
    });
    return () => {
      abort.abort();
      stop();
    };
  }, []);

  return <canvas ref={ref} className="full-canvas" />;
}
