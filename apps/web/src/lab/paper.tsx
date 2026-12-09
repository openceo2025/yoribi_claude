// /lab/paper … 紙の形と素材、写真の部品（WP-01）。
//
//   ?view=materials  3 つの標準素材で同じ図形を並べる（既定）
//   ?view=cut        cutPaper の seed・jitter・facets の違い（細い線は元の形）
//   ?view=custom     エンジンを改造せずに、この画面のファイルだけで書いた素材の例
//   ?view=photo      PhotoItem が場面の外から枠へ入る（flyIn）
//   共通：t=<ms>&freeze=1、seed=<n>、debug=1、ui=0
//
// 絵柄は決めない。色は灰色がかった無個性なもの。

import { useEffect, useRef } from 'react';
import {
  blended,
  circle,
  cutPaper,
  derived,
  ellipse,
  flat,
  Group,
  hardShadow,
  layered,
  material,
  Node,
  offset,
  outline,
  parseStageQuery,
  PhotoItem,
  Plane,
  polygon,
  roundRect,
  Shape,
  Stage,
  svg,
  torn,
  tornEdge,
  withGrain,
  type Material,
  type Primitive,
} from '@yoribi/stage';
import broccoliUrl from '../../../../fixtures/photos/broccoli.jpg';
import rabbitUrl from '../../../../fixtures/photos/white-rabbit.jpg';
import teruteruUrl from '../../../../fixtures/photos/teruteru-bozu.jpg';

const BG = '#e4e0d8';
const PAPER = '#d9d5cc';
const INK = '#8b877f';
const INK2 = '#6f6b64';
const INK3 = '#a9a59c';

const LEAF = 'M 0 -120 C 70 -80 90 10 0 120 C -90 10 -70 -80 0 -120 Z';

class Label extends Node {
  text: string;
  size: number;
  constructor(text: string, size = 28) {
    super('label');
    this.text = text;
    this.size = size;
  }
  override drawSelf(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#4a4640';
    ctx.font = `${this.size}px sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(this.text, 0, 0);
  }
}

/** 元の形を細い線で描く（切ったあとの形と比べるため）。 */
const hairline: Material = material((ctx, path, s) => {
  ctx.strokeStyle = 'rgba(180, 40, 60, 0.8)';
  ctx.lineWidth = 1.2 / s.pixelScale;
  ctx.stroke(s.path2d(path));
});

function backdrop(stage: Stage): Plane {
  const p = new Plane('back', { depth: 0 });
  const v = stage.visibleRect();
  const h = Math.max(2800, v.height + 200);
  p.add(new Shape(outline(roundRect(1480, h)), flat({ fill: BG }), 'paper')).set({
    x: 540,
    y: 960,
  });
  return p;
}

// ---------------------------------------------------------------------------

function standard(grain: boolean): { name: string; m: (fill: string) => Material }[] {
  const g = grain ? { grain: { amount: 0.5 } } : {};
  return [
    { name: 'flat', m: (fill) => flat({ fill, ...g }) },
    {
      name: 'hardShadow',
      m: (fill) => hardShadow({ fill, shadow: 'rgba(52,47,40,0.6)', dx: 10, dy: 14, ...g }),
    },
    { name: 'torn', m: (fill) => torn({ fill, edge: '#f4f1ea', roughness: 7, ...g }) },
  ];
}

function buildMaterials(stage: Stage, seed: number) {
  stage.scene.add(backdrop(stage));
  const p = stage.scene.add(new Plane('pieces', { depth: 0.5 }));
  p.add(new Label('flat', 30)).set({ x: 130, y: 120 });
  p.add(new Label('hardShadow', 30)).set({ x: 420, y: 120 });
  p.add(new Label('torn', 30)).set({ x: 820, y: 120 });
  const colX = [180, 540, 900];
  const rowY = [330, 720, 1110, 1540];
  const rowNames = ['circle', 'leaf (svg)', 'overlap', 'grain'];
  rowNames.forEach((n, i) => p.add(new Label(n, 24)).set({ x: 16, y: (rowY[i] ?? 0) - 170 }));

  standard(false).forEach((mat, ci) => {
    const x = colX[ci] ?? 0;
    p.add(new Shape(cutPaper(circle(120), { seed: seed + 1 }), mat.m(INK), 'circle')).set({
      x,
      y: rowY[0] ?? 0,
    });
    p.add(new Shape(cutPaper(svg(LEAF), { seed: seed + 2 }), mat.m(INK2), 'leaf')).set({
      x,
      y: rowY[1] ?? 0,
      rotation: 0.35,
    });
    const g = p.add(new Group(`overlap${ci}`)).set({ x, y: rowY[2] ?? 0 });
    g.add(
      new Shape(cutPaper(roundRect(220, 150, 12), { seed: seed + 3 }), mat.m(INK3), 'back'),
    ).set({ y: 30 });
    g.add(new Shape(cutPaper(circle(70), { seed: seed + 4 }), mat.m(INK2), 'mid')).set({
      x: -50,
      y: -40,
    });
    g.add(
      new Shape(
        cutPaper(polygon([0, -80, 70, 60, -70, 60]), { seed: seed + 5 }),
        mat.m(INK),
        'front',
      ),
    ).set({
      x: 55,
      y: 10,
    });
  });
  standard(true).forEach((mat, ci) => {
    const x = colX[ci] ?? 0;
    p.add(
      new Shape(cutPaper(roundRect(240, 240, 30), { seed: seed + 6 }), mat.m('#b3afa6'), 'grain'),
    ).set({
      x,
      y: rowY[3] ?? 0,
      rotation: -0.08,
    });
  });
}

function buildCut(stage: Stage, seed: number) {
  stage.scene.add(backdrop(stage));
  const p = stage.scene.add(new Plane('pieces', { depth: 0.5 }));
  const fill = flat({ fill: INK3 });
  const colX = [150, 410, 670, 930];
  const rows: {
    label: string;
    items: { tag: string; shape: Primitive; opts: Parameters<typeof cutPaper>[1] }[];
  }[] = [
    {
      label: 'seed (circle r=100, default jitter / facets)',
      items: [0, 1, 2, 3].map((k) => ({
        tag: `seed ${seed + k}`,
        shape: circle(100),
        opts: { seed: seed + k },
      })),
    },
    {
      label: 'jitter (units)',
      items: [0, 1.5, 4, 8].map((j) => ({
        tag: `jitter ${j}`,
        shape: circle(100),
        opts: { seed, jitter: j },
      })),
    },
    {
      label: 'facets',
      items: [8, 14, 24, 48].map((f) => ({
        tag: `facets ${f}`,
        shape: circle(100),
        opts: { seed, facets: f },
      })),
    },
    {
      label: 'primitives',
      items: [
        { tag: 'roundRect', shape: roundRect(200, 150, 30), opts: { seed } },
        { tag: 'ellipse', shape: ellipse(105, 70), opts: { seed } },
        { tag: 'polygon', shape: polygon(star(5, 105, 50)), opts: { seed } },
        { tag: 'svg path', shape: svg(LEAF), opts: { seed } },
      ],
    },
  ];
  rows.forEach((row, ri) => {
    const y = 330 + ri * 430;
    p.add(new Label(row.label, 26)).set({ x: 16, y: y - 200 });
    row.items.forEach((it, ci) => {
      const x = colX[ci] ?? 0;
      p.add(new Shape(cutPaper(it.shape, it.opts), fill, it.tag)).set({ x, y });
      p.add(new Shape(outline(it.shape), hairline, `${it.tag}-orig`)).set({ x, y });
      p.add(new Label(it.tag, 22)).set({ x: x - 60, y: y + 125 });
    });
  });
}

function star(n: number, r1: number, r2: number): number[] {
  const pts: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// この画面だけで書いた素材（エンジンは触らない）

/** 刷りの版ずれ：2 色を乗算で重ね、片方を世界の向きにずらす。 */
const misprint = (a: string, b: string): Material =>
  layered(
    blended(flat({ fill: a }), 'multiply'),
    blended(offset(flat({ fill: b }), 7, -5, { world: true }), 'multiply', 0.85),
  );

/** 網点：オフスクリーンに点の模様を一度だけ作り、輪郭で切り抜いて乗算する。 */
const halftone = (fill: string, dot: string): Material =>
  material((ctx, path, s) => {
    const p2 = s.path2d(path);
    ctx.fillStyle = fill;
    ctx.fill(p2, 'evenodd');
    const tex = s.memo(`halftone:${dot}`, () => {
      const c = s.createCanvas(12, 12);
      const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
      g.fillStyle = dot;
      g.beginPath();
      g.arc(6, 6, 3.2, 0, Math.PI * 2);
      g.fill();
      return c;
    });
    const pat = ctx.createPattern(tex, 'repeat');
    if (!pat) return;
    const k = 1.2 / s.pixelScale;
    pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    ctx.save();
    ctx.clip(p2, 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = pat;
    ctx.fillRect(-400, -400, 800, 800);
    ctx.restore();
  });

/** 二重の縁：ちぎり縁を 2 回（濃い紙の下に薄い紙）。tornEdge と derived の使い方の例。 */
const doubleTorn = (fill: string): Material =>
  material((ctx, path, s) => {
    const under = derived(path, `under:${s.seed}`, () =>
      tornEdge(path, { seed: s.seed, roughness: 10, offset: 14 }),
    );
    ctx.fillStyle = '#cfcac0';
    ctx.fill(s.path2d(under), 'evenodd');
    torn({ fill, edge: '#f4f1ea', roughness: 4 }).draw(ctx, path, s);
  }, 24);

function buildCustom(stage: Stage, seed: number) {
  stage.scene.add(backdrop(stage));
  const p = stage.scene.add(new Plane('pieces', { depth: 0.5 }));
  const items: { label: string; m: Material }[] = [
    { label: 'misprint (multiply + offset)', m: misprint('#a7b0b3', '#c2a9a0') },
    { label: 'halftone (offscreen pattern)', m: halftone('#c9c5bc', '#77736c') },
    { label: 'double torn (tornEdge)', m: doubleTorn(INK) },
    {
      label: 'grain on any material',
      m: withGrain(misprint('#a7b0b3', '#b7b09f'), { amount: 0.45, size: 2 }),
    },
  ];
  items.forEach((it, i) => {
    const x = i % 2 === 0 ? 280 : 800;
    const y = 360 + Math.floor(i / 2) * 520;
    p.add(new Label(it.label, 24)).set({ x: x - 230, y: y - 230 });
    const g = p.add(new Group(`set${i}`)).set({ x, y });
    g.add(new Shape(cutPaper(circle(110), { seed: seed + i }), it.m, 'a')).set({ x: -50, y: -10 });
    g.add(new Shape(cutPaper(svg(LEAF), { seed: seed + 10 + i }), it.m, 'b')).set({
      x: 70,
      y: 20,
      rotation: 0.6,
      scaleX: 0.8,
      scaleY: 0.8,
    });
  });
  // isolate：重なった部品を、ひとまとまりで半透明にする（左は isolate なし）
  const y = 1500;
  p.add(new Label('opacity 0.55: plain / isolate', 24)).set({ x: 50, y: y - 230 });
  [false, true].forEach((iso, i) => {
    const g = p.add(new Group(`iso${i}`)).set({ x: 280 + i * 520, y, opacity: 0.55, isolate: iso });
    g.add(new Shape(cutPaper(circle(110), { seed }), flat({ fill: INK2 }), 'a')).set({ x: -50 });
    g.add(new Shape(cutPaper(circle(110), { seed: seed + 1 }), flat({ fill: INK2 }), 'b')).set({
      x: 60,
      y: 30,
    });
  });
}

// ---------------------------------------------------------------------------

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

function buildPhoto(stage: Stage, seed: number, images: HTMLImageElement[]) {
  stage.scene.add(backdrop(stage));
  const p = stage.scene.add(new Plane('photos', { depth: 0.6 }));
  // 枠（写真が入る場所の目印）
  const slots = [
    { x: 300, y: 520, r: -0.05, w: 360, h: 270 },
    { x: 780, y: 760, r: 0.06, w: 300, h: 300 },
    { x: 330, y: 1130, r: 0.03, w: 280, h: 370 },
    { x: 790, y: 1420, r: -0.07, w: 340, h: 255 },
  ];
  const marks = stage.scene.add(new Plane('slots', { depth: 0.4 }));
  slots.forEach((s, i) => {
    marks
      .add(
        new Shape(
          cutPaper(roundRect(s.w + 40, s.h + 40, 4), { seed: seed + 40 + i }),
          flat({ fill: '#d4cfc5' }),
          `slot${i}`,
        ),
      )
      .set({ x: s.x, y: s.y, rotation: s.r });
  });
  const v = stage.visibleRect();
  slots.forEach((s, i) => {
    const photo = p.add(
      new PhotoItem({
        image: images[i % images.length] ?? null,
        width: s.w,
        height: s.h,
        seed: seed * 13 + i,
        orientation: i === 3 ? 90 : 0,
        name: `photo${i}`,
      }),
    );
    // 場面の外（下）から枠へ。順に 350ms ずつ遅れて入る
    photo.flyIn(
      {
        x: s.x + (i % 2 === 0 ? -200 : 200),
        y: v.y + v.height + 300,
        rotation: s.r * 6 + 0.4,
        scale: 0.8,
      },
      { x: s.x, y: s.y, rotation: s.r },
      1100,
      { start: 300, delay: i * 350, arc: 160 },
    );
  });
}

function Links({ q }: { q: URLSearchParams }) {
  const link = (v: string) => {
    const n = new URLSearchParams(q);
    n.set('view', v);
    n.delete('t');
    n.delete('freeze');
    return (
      <a
        key={v}
        href={`?${n.toString()}`}
        style={{ marginRight: 8, fontWeight: (q.get('view') ?? 'materials') === v ? 700 : 400 }}
      >
        {v}
      </a>
    );
  };
  return (
    <div
      className="dev-text"
      style={{ position: 'fixed', top: 0, left: 0, padding: 6, fontSize: 12 }}
    >
      view: {['materials', 'cut', 'custom', 'photo'].map(link)}
    </div>
  );
}

export default function PaperLab() {
  const ref = useRef<HTMLCanvasElement>(null);
  const q = parseStageQuery(window.location.search);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const query = parseStageQuery(window.location.search);
    const seed = query.seed ?? 1;
    const view = query.params.get('view') ?? 'materials';
    let stage: Stage | null = null;
    let cancelled = false;

    const setup = async () => {
      const images =
        view === 'photo'
          ? await Promise.all([rabbitUrl, broccoliUrl, teruteruUrl].map(loadImage))
          : [];
      if (cancelled) return;
      stage = new Stage({
        canvas,
        seed,
        paper: PAPER,
        background: BG,
        frameRate: query.frameRate ?? null,
        ...(query.debug ? { debug: query.debug } : {}),
      });
      if (view === 'cut') buildCut(stage, seed);
      else if (view === 'custom') buildCustom(stage, seed);
      else if (view === 'photo') buildPhoto(stage, seed, images);
      else buildMaterials(stage, seed);
      stage.run({ t: query.t ?? 0, freeze: query.freeze });
      document.documentElement.dataset['ready'] = '1';
    };
    void setup();
    return () => {
      cancelled = true;
      stage?.destroy();
    };
  }, []);

  return (
    <>
      <canvas ref={ref} className="full-canvas" />
      {q.params.get('ui') !== '0' && <Links q={q.params} />}
    </>
  );
}
