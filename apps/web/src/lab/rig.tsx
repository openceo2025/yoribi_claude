// /lab/rig … 見本の人型（WP-01）。
//
//   ?view=live    6 体が待機動作（既定）。pose=stand|sit|walk|raise|sitraise|behind
//   ?view=poses   4 ポーズ × 6 体の一覧
//   ?view=walk    歩きの 1 周期を 8 コマ（上：なめらか、下：12fps のコマ打ち）
//   ?view=hold    1/24 秒おきの 12 コマ（なめらか／12fps／8fps）。コマ打ちで姿勢が保持されることを見る
//   共通：fps=smooth|12|8、mat=flat|shadow|torn、debug=1、t=<ms>&freeze=1、seed=<n>、ui=0、bench=<フレーム数>
//   advance=1 … t まで時計を 1/60 秒ずつ進めて描く（seek との一致を確かめる）
//
// stage は React を知らない。ここでは canvas を用意して、素の API を呼ぶだけ。

import { useEffect, useRef } from 'react';
import {
  createSampleFigure,
  flat,
  hardShadow,
  Node,
  parseStageQuery,
  PhotoItem,
  quantize,
  Plane,
  roundRect,
  outline,
  SAMPLE_PALETTES,
  samplePoses,
  Shape,
  Stage,
  torn,
  type FigureRole,
  type FrameRate,
  type Material,
  type Rig,
} from '@yoribi/stage';

const BG = '#e4e0d8';
const PAPER = '#d9d5cc';

type Mat = 'flat' | 'shadow' | 'torn';

function figureMaterial(kind: Mat) {
  return (role: FigureRole, color: string): Material => {
    if (kind === 'shadow') {
      return hardShadow({ fill: color, shadow: 'rgba(50,45,40,0.45)', dx: 4, dy: 5 });
    }
    if (kind === 'torn') {
      return torn({ fill: color, edge: '#f3f0e9', roughness: role === 'feature' ? 1 : 3 });
    }
    return flat({ fill: color });
  };
}

/** 見本画面の文字（設計空間に描く。製品の文字は DOM で重ねる）。 */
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

/** 見えている範囲より広い地の紙（上下のはみ出しまで届く）。 */
function backdrop(stage: Stage): Plane {
  const p = new Plane('back', { depth: 0 });
  const v = stage.visibleRect();
  const h = Math.max(2800, v.height + 200);
  p.add(new Shape(outline(roundRect(1080 + 400, h)), flat({ fill: BG }), 'paper')).set({
    x: 540,
    y: 960,
  });
  return p;
}

function ground(y: number, x0 = -100, x1 = 1180): Shape {
  return new Shape(outline(roundRect(x1 - x0, 6, 0)), flat({ fill: '#cfc9be' }), 'ground').set({
    x: (x0 + x1) / 2,
    y: y + 3,
  });
}

function dummyImage(seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 120;
  c.height = 90;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#a7a39b';
  g.fillRect(0, 0, 120, 90);
  g.fillStyle = '#8f8b83';
  for (let i = 0; i < 6; i++) g.fillRect(i * 22 + (seed % 7), 0, 9, 90);
  g.fillStyle = '#c9c5bc';
  g.beginPath();
  g.arc(60, 45, 22, 0, Math.PI * 2);
  g.fill();
  return c;
}

function makeFigure(i: number, seed: number, mat: Mat, idle = true): Rig {
  return createSampleFigure({
    idle,
    seed: seed * 101 + i,
    colors: SAMPLE_PALETTES[i % SAMPLE_PALETTES.length] ?? {},
    material: figureMaterial(mat),
    name: `figure${i}`,
  });
}

function applyPose(rig: Rig, pose: string, at = 0) {
  switch (pose) {
    case 'sit':
      rig.play(samplePoses.sit, { at });
      break;
    case 'walk':
      rig.play(samplePoses.walk, { at });
      break;
    case 'raise':
      rig.play(samplePoses.stand, { at });
      rig.setLayer('raise', samplePoses.raiseHand, { at });
      break;
    case 'sitraise':
      rig.play(samplePoses.sit, { at });
      rig.setLayer('raise', samplePoses.raiseHand, { at });
      break;
    case 'behind':
      rig.play(samplePoses.handsBehind, { at });
      break;
    default:
      rig.play(samplePoses.stand, { at });
  }
}

function buildLive(stage: Stage, seed: number, mat: Mat, pose: string, signal: AbortSignal) {
  stage.scene.add(backdrop(stage));
  const mid = stage.scene.add(new Plane('figures', { depth: 0.5 }));
  const rows = [880, 1500];
  rows.forEach((y) => mid.add(ground(y)));
  const rigs: Rig[] = [];
  for (let i = 0; i < 6; i++) {
    const rig = makeFigure(i, seed, mat);
    rig.set({
      x: 200 + (i % 3) * 340,
      y: rows[Math.floor(i / 3)] ?? 0,
      scaleX: 1.25,
      scaleY: 1.25,
    });
    rig.facing = i % 2 === 0 ? 1 : -1;
    rig.timeOffset = i * 137;
    applyPose(rig, pose);
    mid.add(rig);
    rigs.push(rig);
  }
  // 手のソケットに写真を持たせる（1 体目）
  const photo = new PhotoItem({ image: dummyImage(seed), width: 70, height: 52, seed: seed + 5 });
  photo.set({ y: 30, rotation: 0.15 });
  photo.interactive = false;
  rigs[0]?.socket('handF').add(photo);

  // 触った人形が手を上げ下げする（pick の見本）
  stage.canvas.addEventListener(
    'pointerdown',
    (e) => {
      const r = stage.canvas.getBoundingClientRect();
      const hit = stage.pick(e.clientX - r.left, e.clientY - r.top);
      const rig = rigs.find((x) => x === hit);
      if (!rig) return;
      const up = rig.data['up'] === true;
      rig.data['up'] = !up;
      rig.setLayer('tap', up ? null : samplePoses.raiseHand, { at: rig.time, blend: 300 });
    },
    { signal },
  );
  return rigs;
}

function buildPoses(stage: Stage, seed: number, mat: Mat) {
  stage.scene.add(backdrop(stage));
  const p = stage.scene.add(new Plane('figures', { depth: 0.5 }));
  const poses = ['stand', 'sit', 'walk', 'raise'];
  poses.forEach((pose, row) => {
    const y = 420 + row * 440;
    p.add(ground(y));
    p.add(new Label(pose, 30)).set({ x: 24, y: y - 400 });
    for (let i = 0; i < 6; i++) {
      const rig = makeFigure(i, seed, mat);
      rig.set({ x: 95 + i * 178, y, scaleX: 0.95, scaleY: 0.95 });
      rig.facing = i % 2 === 0 ? 1 : -1;
      applyPose(rig, pose);
      // 歩きは 1 体ずつ位相をずらす
      if (pose === 'walk') rig.timeOffset = i * 125;
      p.add(rig);
    }
  });
}

function buildSheet(
  stage: Stage,
  seed: number,
  mat: Mat,
  rows: { label: string; fps: FrameRate }[],
  cols: number,
  step: number,
  title: string,
) {
  stage.scene.add(backdrop(stage));
  const p = stage.scene.add(new Plane('figures', { depth: 0.5 }));
  p.add(new Label(title, 32)).set({ x: 24, y: 150 });
  const colW = 1080 / cols;
  const scale = Math.min(0.9, colW / 160);
  const top = 220;
  const rowH = (1800 - top) / rows.length;
  rows.forEach((r, ri) => {
    const y = top + rowH * (ri + 1) - 70;
    p.add(ground(y));
    p.add(new Label(r.label, 28)).set({ x: 24, y: y - rowH + 110 });
    for (let c = 0; c < cols; c++) {
      const rig = makeFigure(0, seed, mat, false);
      rig.set({ x: colW * (c + 0.5), y, scaleX: scale, scaleY: scale });
      rig.play(samplePoses.walk, { at: 0 });
      rig.timeOffset = c * step;
      rig.frameRate = r.fps;
      p.add(rig);
      const t = c * step;
      // コマ打ちの段は、実際に使われた（切り下げ後の）時刻も書く
      const shown =
        r.fps === null ? `${Math.round(t)}` : `${Math.round(t)}→${Math.round(quantize(t, r.fps))}`;
      p.add(new Label(shown, 18)).set({ x: colW * c + 4, y: y + 20 });
    }
  });
}

function Links({ q }: { q: URLSearchParams }) {
  const link = (k: string, v: string) => {
    const n = new URLSearchParams(q);
    n.set(k, v);
    n.delete('t');
    n.delete('freeze');
    const on = (q.get(k) ?? '') === v;
    return (
      <a
        key={k + v}
        href={`?${n.toString()}`}
        style={{ marginRight: 8, fontWeight: on ? 700 : 400 }}
      >
        {v}
      </a>
    );
  };
  return (
    <div
      className="dev-text"
      style={{ position: 'fixed', top: 0, left: 0, padding: 6, fontSize: 12, lineHeight: 1.8 }}
    >
      <div>view: {['live', 'poses', 'walk', 'hold'].map((v) => link('view', v))}</div>
      <div>
        pose: {['stand', 'sit', 'walk', 'raise', 'sitraise', 'behind'].map((v) => link('pose', v))}
      </div>
      <div>
        fps: {['smooth', '12', '8'].map((v) => link('fps', v))} mat:{' '}
        {['flat', 'shadow', 'torn'].map((v) => link('mat', v))}
        debug: {['0', '1'].map((v) => link('debug', v))}
      </div>
    </div>
  );
}

export default function RigLab() {
  const ref = useRef<HTMLCanvasElement>(null);
  const q = parseStageQuery(window.location.search);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const query = parseStageQuery(window.location.search);
    const seed = query.seed ?? 1;
    const mat = (query.params.get('mat') ?? 'flat') as Mat;
    const view = query.params.get('view') ?? 'live';
    const abort = new AbortController();
    const stage = new Stage({
      canvas,
      seed,
      paper: PAPER,
      background: BG,
      frameRate: query.frameRate ?? null,
      ...(query.debug ? { debug: query.debug } : {}),
    });

    if (view === 'poses') buildPoses(stage, seed, mat);
    else if (view === 'walk')
      buildSheet(
        stage,
        seed,
        mat,
        [
          { label: 'smooth', fps: null },
          { label: '12fps (steps)', fps: 12 },
        ],
        8,
        125,
        'walk cycle 1000ms / 8 samples (ms)',
      );
    else if (view === 'hold')
      buildSheet(
        stage,
        seed,
        mat,
        [
          { label: 'smooth', fps: null },
          { label: '12fps', fps: 12 },
          { label: '8fps', fps: 8 },
        ],
        12,
        1000 / 24,
        'consecutive frames, 1/24 s apart (ms)',
      );
    else buildLive(stage, seed, mat, query.params.get('pose') ?? 'stand', abort.signal);

    const bench = Number(query.params.get('bench') ?? 0);
    if (bench > 0) {
      // 1 フレームの update + 描画の時間を測る（時計を 1/60 秒ずつ進める）。
      // submit … stage.render() の中の時間（Canvas への命令を積むまで）
      // frame  … それに 1 画素の読み戻しを足した時間（ラスタ化の完了まで待つので、実際の 1 フレームの重さに近い）
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      const submit: number[] = [];
      const frame: number[] = [];
      for (let i = 0; i < bench + 20; i++) {
        const t0 = performance.now();
        stage.renderAt(i * (1000 / 60));
        ctx.getImageData(0, 0, 1, 1);
        const t1 = performance.now();
        if (i >= 20) {
          submit.push(stage.stats.renderMs);
          frame.push(t1 - t0);
        }
      }
      const summary = (xs: number[]) => {
        const v = [...xs].sort((a, b) => a - b);
        const pct = (p: number) =>
          +(v[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0).toFixed(2);
        return {
          mean: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2),
          p50: pct(0.5),
          p95: pct(0.95),
          max: pct(1),
        };
      };
      (window as unknown as { __captureReport: unknown }).__captureReport = {
        frames: frame.length,
        canvas: `${canvas.width}x${canvas.height}`,
        submitMs: summary(submit),
        frameMs: summary(frame),
      };
    }

    if (query.params.get('advance') === '1' && query.t) {
      // 再現性の確認用：0 から 1/60 秒ずつ advance して描き続け、t に着いたところで止める
      // （seek で直接 t を描いた絵と画素が一致するはず）
      const n = Math.ceil(query.t / (1000 / 60));
      for (let i = 0; i < n; i++) {
        stage.clock.advance(query.t / n);
        stage.render();
      }
      if (!query.freeze) stage.start();
    } else {
      stage.run({ t: query.t ?? 0, freeze: query.freeze });
    }
    document.documentElement.dataset['ready'] = '1';
    return () => {
      abort.abort();
      stage.destroy();
    };
  }, []);

  return (
    <>
      <canvas ref={ref} className="full-canvas" />
      {q.params.get('ui') !== '0' && <Links q={q.params} />}
    </>
  );
}
