// /lab/pager … めくり（WP-02）。上へフリックすると、紙の層が前後でずれながら流れ、遠景は残る。
//
//   指定なし          実際に指やマウスでめくれる（ホイール、↑↓、Space、PageUp/PageDown も）
//   ?progress=1.5     途中で止めて描く（同じ値なら同じ絵）
//   ?demo=flick       台本つきの自動フリック（6 秒：行って、戻って、鍵つきに当たる）。t=<ms> と組める
//   ?pages=6          ページの数（既定 3。見た目は 3 種を繰り返す）
//   ?lock=0           3 枚目の鍵を最初から外す（既定は鍵つき。2 枚目の札を押すと外れる）
//   ?reduce=1         動きを減らす（ずれの代わりに短いフェード）
//   共通：t、freeze=1、seed、fps、debug、bench（labkit.ts）
//
// 見本は無個性のまま。色・形は写さなくてよい。語りの文は packages/scenario の 1 日目（そのまま）。

import '@fontsource/zen-maru-gothic/500.css';
import { useEffect, useRef } from 'react';
import { BEATS } from '@yoribi/scenario';
import {
  circle,
  cutPaper,
  ellipse,
  flat,
  Group,
  hardShadow,
  loadFontFor,
  material,
  Pager,
  PhotoItem,
  Plane,
  polygon,
  rng,
  roundRect,
  createSampleFigure,
  SAMPLE_PALETTES,
  samplePoses,
  Shape,
  Stage,
  TextBlock,
  torn,
  withGrain,
  applyGrain,
  type Material,
  type Interpolatable,
  type Node,
  type PageDef,
  type TextStyle,
} from '@yoribi/stage';
import { labNumber, labQuery, labStageOptions, loadImage, runLab } from '../labkit.ts';

// 紙の質感を濃くした版（?paper=rich）：どの紙にも紙の目を乗算で重ねる。焼く（cache）効き目を測るため
let richPaper = false;
let cacheWrong = false;
const tex = (m: Material): Material => (richPaper ? withGrain(m, { amount: 0.55 }) : m);
import rabbitUrl from '../../../../fixtures/photos/white-rabbit.jpg';

/** 全角の空白（ソースに直接書かない） */
const SP = String.fromCharCode(0x3000);
const PAPER = '#d9d5cc';
const FONT = 'Zen Maru Gothic';
const INK = '#3d3a35';

const narrationStyle: TextStyle = {
  family: FONT,
  weight: 500,
  size: 44,
  lineHeight: 1.65,
  color: INK,
};
const titleStyle: TextStyle = {
  family: FONT,
  weight: 500,
  size: 30,
  lineHeight: 1.4,
  letterSpacing: 4,
  color: '#6d675e',
};
const tagStyle: TextStyle = {
  family: FONT,
  weight: 500,
  size: 32,
  lineHeight: 1.5,
  color: INK,
  align: 'center',
};

// ---------------------------------------------------------------------------
// 残る遠景（空・太陽・遠い山・水平線）：1 枚だけ作り、ページごとの値を補間して受け取る

interface SkyValues {
  top: string;
  bottom: string;
}
interface SunValues {
  x: number;
  y: number;
  r: number;
  color: string;
}

const PERSIST: Record<string, Interpolatable>[] = [
  {
    sky: { top: '#c2cdd1', bottom: '#ebe3cf' },
    sun: { x: 230, y: 700, r: 105, color: '#efdcaa' },
    mountains: { color: '#a6aeab' },
    horizon: { color: '#98aaac', line: '#b9c4c2' },
  },
  {
    sky: { top: '#aec3cd', bottom: '#e5e7dd' },
    sun: { x: 600, y: 610, r: 95, color: '#f4edcf' },
    mountains: { color: '#9aa4a3' },
    horizon: { color: '#8fa5aa', line: '#c3cfcd' },
  },
  {
    sky: { top: '#bdaeb0', bottom: '#ecd1b0' },
    sun: { x: 860, y: 760, r: 115, color: '#e9a37a' },
    mountains: { color: '#938b92' },
    horizon: { color: '#9a9398', line: '#d8bca6' },
  },
];

const gradient = material((ctx, path, s) => {
  const v = s.node.data['sky'] as SkyValues | undefined;
  if (!v) return;
  const g = ctx.createLinearGradient(0, -1300, 0, 1300);
  g.addColorStop(0, v.top);
  g.addColorStop(0.62, v.bottom);
  g.addColorStop(1, v.bottom);
  ctx.fillStyle = g;
  ctx.fill(s.path2d(path), 'evenodd');
});

const fromData = (key: string) =>
  material((ctx, path, s) => {
    const c = s.node.data[key] as string | undefined;
    if (!c) return;
    ctx.fillStyle = c;
    ctx.fill(s.path2d(path), 'evenodd');
  });

/**
 * 残る層の値を受け取る関数を、「値が変わったら焼き直しを頼む」ように包む。
 * 残る層は焼いておく（node.cache）。めくりの間は値が補間されて毎フレーム変わるので焼き直し、
 * 止まっている間は焼いた画像を置くだけになる。
 */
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

function persistentPlanes(pager: Pager, stage: Stage) {
  const sky = new Plane('sky', { depth: 0, persist: 'sky' });
  sky.cache = true;
  const skyShape = sky.add(
    new Shape(cutPaper(roundRect(1400, 2900), { seed: 1, jitter: 0 }), gradient, 'sky'),
  );
  skyShape.set({ x: 540, y: 960 });
  pager.addPersistent(
    sky,
    onChange(skyShape, (v) => (skyShape.data['sky'] = v)),
  );

  const sun = new Plane('sun', { depth: 0.05, persist: 'sun' });
  sun.cache = true;
  const disc = sun.add(new Shape(cutPaper(circle(100), { seed: 3 }), fromData('color'), 'sun'));
  pager.addPersistent(
    sun,
    onChange(disc, (v) => {
      const s = v as unknown as SunValues;
      disc.set({ x: s.x, y: s.y, scaleX: s.r / 100, scaleY: s.r / 100 });
      disc.data['color'] = s.color;
    }),
  );

  const far = new Plane('mountains', { depth: 0.1, persist: 'mountains' });
  far.cache = true;
  const ridge = far.add(
    new Shape(
      cutPaper(
        polygon([
          -200, 1300, -200, 1080, 60, 930, 240, 1040, 420, 880, 640, 1060, 820, 960, 1000, 1030,
          1280, 900, 1280, 1300,
        ]),
        { seed: 5, jitter: 6 },
      ),
      fromData('color'),
      'ridge',
    ),
  );
  pager.addPersistent(
    far,
    onChange(ridge, (v) => (ridge.data['color'] = (v as { color: string }).color)),
  );

  const horizon = new Plane('horizon', { depth: 0.15, persist: 'horizon' });
  horizon.cache = true;
  const sea = horizon.add(
    new Shape(cutPaper(roundRect(1500, 1400), { seed: 7, jitter: 0 }), fromData('color'), 'sea'),
  );
  // 海は下のはみ出しまで（めくりの間、ページの地面が抜けたところに見える）
  sea.set({ x: 540, y: 1180 + 700 });
  const line = horizon.add(
    new Shape(cutPaper(roundRect(1500, 8), { seed: 8, jitter: 0 }), fromData('color'), 'line'),
  );
  line.set({ x: 540, y: 1180 });
  pager.addPersistent(
    horizon,
    onChange(horizon, (v) => {
      const h = v as { color: string; line: string };
      sea.data['color'] = h.color;
      line.data['color'] = h.line;
    }),
  );

  // ?paper=rich：残る層（空・山・海）の紙の目は、色の層とは別の 1 枚にして焼く。
  // 色はめくりの間に補間で変わるが、目は変わらない。目の 1 枚を multiply で、残る層の全部に掛け合わせる。
  // こうすると、めくりの間は色だけを塗り直せばよい（目を毎フレーム塗り直さない）
  if (richPaper) {
    const grain = stage.scene.add(new Plane('persist-grain', { depth: 0.16 }));
    grain.cache = true;
    grain.blend = 'multiply';
    grain.add(new Shape(skyShape.path, grainOnly, 'grain')).set({ x: skyShape.x, y: skyShape.y });
  }
}

const grainOnly = material((ctx, path, s) => applyGrain(ctx, path, s, { amount: 0.55 }));

// ---------------------------------------------------------------------------
// ページの層（残らない）

const MID = ['#b9b19f', '#aeb3a0', '#b7a99c'];
const GROUND = ['#cbbfa6', '#c4c1a8', '#c9b7a3'];
const FRONT = ['#8f907e', '#87907f', '#958a7c'];
const FRONT_GROUND = ['#bdb095', '#b5b298', '#bca892'];

function band(pageIndex: number, title: string, body: string, seed: number): Group {
  const g = new Group('band');
  const head = g.add(new TextBlock(title, titleStyle, { width: 820, name: 'title' }));
  const text = g.add(new TextBlock(body, narrationStyle, { width: 820, name: 'narration' }));
  const hm = head.measure();
  const tm = text.measure();
  const pad = 46;
  const h = hm.height + 14 + tm.height + pad * 2;
  const paper = g.add(
    new Shape(
      cutPaper(roundRect(820 + pad * 2, h, 6, 0, h / 2), { seed, jitter: 3 }),
      tex(hardShadow({ fill: '#f3efe6', shadow: 'rgba(60,52,44,0.28)', dx: 6, dy: 8 })),
      'paper',
    ),
  );
  paper.z = -1;
  paper.x = 0;
  head.set({ x: -410, y: pad });
  text.set({ x: -410, y: pad + hm.height + 14 });
  g.set({ x: 540, y: 150 + (pageIndex % 2) * 30, rotation: pageIndex % 2 === 0 ? -0.025 : 0.018 });
  return g;
}

function buildPage(
  i: number,
  seed: number,
  photo: HTMLImageElement | null,
  lockTag: { node: Group | null; text: TextBlock | null },
  unlocked: () => boolean,
): Plane[] {
  const v = i % 3;
  const r = rng(seed * 7919 + i);

  // 中景：地面と、木や岩の代わりの単純な形（下のはみ出しまで届く）
  // 動かない層（中景・語りの帯・最前景）は焼いておく。キャラの層は待機動作があるので焼かない
  const mid = new Plane(`p${i}:mid`, { depth: 0.35 });
  mid.cache = true;
  mid
    .add(
      new Shape(
        cutPaper(roundRect(1300, 560, 0), { seed: seed + i * 11, jitter: 5 }),
        tex(flat({ fill: GROUND[v] as string })),
        'ground',
      ),
    )
    .set({ x: 540, y: 1700 });
  for (let k = 0; k < 4; k++) {
    const x = 80 + k * 300 + r.range(-60, 60);
    const h = r.range(160, 320);
    mid
      .add(
        new Shape(
          cutPaper(ellipse(r.range(70, 130), h / 2), { seed: seed + i * 31 + k }),
          tex(flat({ fill: MID[(v + k) % 3] as string })),
          `bush${k}`,
        ),
      )
      .set({ x, y: 1430 - h / 2 + 40 });
  }

  // キャラの層（基準の層。指と同じ量だけ動く）
  const chars = new Plane(`p${i}:chars`, { depth: 0.6 });
  // ?cachewrong=1：わざと動く層（待機動作のあるキャラ）を焼く。警告が出ることの確認用
  chars.cache = cacheWrong;
  for (let k = 0; k < 6; k++) {
    const rig = createSampleFigure({
      seed: seed * 101 + k,
      colors: SAMPLE_PALETTES[k % SAMPLE_PALETTES.length] ?? {},
      material: (_role, color) => flat({ fill: color }),
      name: `figure${k}`,
    });
    rig.set({ x: 120 + k * 168, y: 1700 + (k % 2) * 40, scaleX: 1.3, scaleY: 1.3 });
    rig.facing = k < 3 ? 1 : -1;
    rig.timeOffset = k * 173 + i * 61;
    rig.play(v === 2 && k % 2 === 0 ? samplePoses.sit : samplePoses.stand, { at: 0 });
    if (v === 1 && k === 2 && photo) {
      // 2 枚目：写真を掲げる
      rig.setLayer('raise', samplePoses.raiseHand, { at: 0 });
      const p = new PhotoItem({ image: photo, width: 150, height: 112, seed: seed + 77 });
      p.set({ y: 40, rotation: 0.12 });
      p.interactive = false;
      rig.socket('handF').add(p);
    }
    chars.add(rig);
  }

  // 語りの帯
  const beat = BEATS[v];
  const bandPlane = new Plane(`p${i}:band`, { depth: 0.8 });
  bandPlane.cache = true;
  bandPlane.add(
    band(i, `${beat?.day ?? 1}日目${SP}${beat?.title ?? ''}`, beat?.narration ?? '', seed + i * 5),
  );

  // 最前景：草の代わりの形（下のはみ出しまで）
  const front = new Plane(`p${i}:front`, { depth: 0.95 });
  front.cache = true;
  // 手前の地面の帯（中景の地面とは別の紙。下のはみ出しまで）
  front
    .add(
      new Shape(
        cutPaper(roundRect(1300, 420, 0), { seed: seed + i * 13, jitter: 6 }),
        tex(flat({ fill: FRONT_GROUND[v] as string })),
        'front-ground',
      ),
    )
    .set({ x: 540, y: 2130 });
  for (let k = 0; k < 7; k++) {
    const x = -40 + k * 190 + r.range(-40, 40);
    const h = r.range(180, 300);
    front
      .add(
        new Shape(
          cutPaper(ellipse(r.range(70, 110), h / 2), { seed: seed + i * 53 + k }),
          tex(torn({ fill: FRONT[(v + k) % 3] as string, edge: '#e8e2d4', roughness: 4 })),
          `grass${k}`,
        ),
      )
      .set({ x, y: 2120 + r.range(-20, 60), rotation: r.range(-0.25, 0.25) });
  }

  // 2 枚目の終わりの札：次は鍵つき。押すと外れる（見本用の操作）
  if (i === 1) {
    const tag = new Group('lock-tag');
    const txt = tag.add(
      new TextBlock(
        unlocked() ? '開いた　上へめくれる' : 'つぎは鍵つき　ここを押すと開く',
        tagStyle,
        {
          width: 560,
          anchorX: 0.5,
          anchorY: 0.5,
          name: 'lock-text',
        },
      ),
    );
    const paper = tag.add(
      new Shape(
        cutPaper(roundRect(600, 110, 4), { seed: seed + 99 }),
        tex(hardShadow({ fill: '#efe9dc', shadow: 'rgba(60,52,44,0.3)', dx: 5, dy: 6 })),
        'lock-paper',
      ),
    );
    paper.z = -1;
    tag.set({ x: 540, y: 1960, rotation: 0.03 });
    tag.interactive = true;
    front.add(tag);
    lockTag.node = tag;
    lockTag.text = txt;
  }
  return [mid, chars, bandPlane, front];
}

// ---------------------------------------------------------------------------
// 台本つきの自動フリック（設計空間の y、時刻 ms）。同じ t なら同じ絵になるよう、毎フレーム頭から流し直す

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

const FLICK_SCRIPT: Ev[] = [
  ...drag(600, 1500, -460, 130), // 弾いて 2 枚目へ
  ...drag(2000, 900, 460, 130), // 弾いて戻る
  ...drag(3000, 1500, -460, 130), // もう一度 2 枚目へ
  ...drag(4200, 1650, -760, 700, 250), // 鍵つきの 3 枚目へ引っぱる → 抵抗があって戻る
];

function fingerAt(script: Ev[], t: number): number | null {
  let y: number | null = null;
  for (const e of script) {
    if (e.t > t) break;
    y = e.type === 'up' ? null : e.y;
  }
  return y;
}

// ---------------------------------------------------------------------------

export default function PagerLab() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    richPaper = q.params.get('paper') === 'rich';
    cacheWrong = q.params.get('cachewrong') === '1';
    const seed = q.seed ?? 1;
    const count = Math.max(1, Math.round(labNumber(q, 'pages', 3)));
    const demo = q.params.get('demo');
    const fixedProgress = labNumber(q, 'progress');
    let unlocked = q.params.get('lock') === '0';

    const stage = new Stage({ canvas, ...labStageOptions(q), paper: PAPER, background: '#e9e3d6' });
    let photo: HTMLImageElement | null = null;
    const lockTag: { node: Group | null; text: TextBlock | null } = { node: null, text: null };

    const pages: PageDef[] = Array.from({ length: count }, (_, i) => ({
      persist: PERSIST[i % 3] as Record<string, Interpolatable>,
      build: (index) => buildPage(index, seed, photo, lockTag, () => unlocked),
    }));
    const pager = new Pager(stage, {
      pages,
      canAdvance: (i) => unlocked || i !== 1,
      ...(q.params.get('reduce') === '1' ? { reducedMotion: true } : {}),
    });
    persistentPlanes(pager, stage);

    // 台本の指の位置（見本の動画のための目印）
    const overlay = stage.scene.add(new Plane('finger', { depth: 1 }));
    const finger = overlay.add(
      new Shape(cutPaper(circle(46), { seed: 2 }), flat({ fill: 'rgba(40,36,32,0.28)' }), 'finger'),
    );
    finger.visible = false;

    if (demo === 'flick') {
      stage.onFrame = (t) => {
        pager.setProgress(0);
        for (const e of FLICK_SCRIPT) {
          if (e.t > t) break;
          if (e.type === 'down') pager.pointerDown(e.y, e.t);
          else if (e.type === 'move') pager.pointerMove(e.y, e.t);
          else pager.pointerUp(e.t);
        }
        pager.update(t);
        const fy = fingerAt(FLICK_SCRIPT, t);
        finger.visible = fy !== null;
        finger.set({ x: 760, y: fy ?? 0 });
      };
    } else {
      if (fixedProgress !== undefined) pager.setProgress(fixedProgress);
      stage.onFrame = (t) => pager.update(t);
      pager.onTap = (x, y) => {
        const hit = stage.scene.planes.length ? pickTag(stage, x, y, lockTag.node) : false;
        if (hit && !unlocked) {
          unlocked = true;
          if (lockTag.text) lockTag.text.text = '開いた　上へめくれる';
        }
      };
    }
    const detach = demo ? () => {} : pager.attach(canvas);

    // 撮影・試験のための読み口
    (window as unknown as { __pager: unknown }).__pager = {
      state: () => ({
        progress: pager.progress,
        target: pager.target,
        unlocked,
        referenceDistance: pager.referenceDistance(),
        scale: stage.viewport.scale,
        planes: stage.scene.planes.map((p) => ({ name: p.name, y: p.y, depth: p.depth })),
      }),
      layout: (a: number, f: number) =>
        pager.transitionLayout(a, f).map((l) => ({
          name: l.plane.name,
          page: l.page,
          role: l.role,
          depth: l.depth,
          offsetY: l.offsetY,
          restTop: l.restTop,
          restBottom: l.restBottom,
        })),
      visible: () => stage.visibleRect(),
    };

    const texts = [
      ...BEATS.slice(0, 3).flatMap((b) => [`${b.day}日目${SP}${b.title}`, b.narration]),
      'つぎは鍵つき　ここを押すと開く',
      '開いた　上へめくれる',
    ];
    const before = Promise.all([
      loadImage(rabbitUrl).then((img) => (photo = img)),
      ...texts.map((s) => loadFontFor(narrationStyle, s)),
      ...texts.map((s) => loadFontFor(titleStyle, s)),
    ]);
    const stop = runLab(stage, q, {
      before,
      report: () => ({ demo, progress: pager.progress }),
    });
    return () => {
      detach();
      stop();
    };
  }, []);

  return <canvas ref={ref} className="full-canvas" />;
}

function pickTag(stage: Stage, x: number, y: number, tag: Group | null): boolean {
  if (!tag) return false;
  const [lx, ly] = tag.toLocal(x, y);
  const b = { w: 600, h: 110 };
  return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2 && stage.scene.planes.length > 0;
}
