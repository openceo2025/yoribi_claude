// 計測：1 フレームの描画時間を測る。どの見本画面からも同じ形で使う。
//
//   const report = benchmark(stage, { frames: 120, start: 0 });
//   // { frames, canvas, submitMs: { mean, p50, p95, max }, frameMs: { ... } }
//
// - submit … stage.render() の中の時間（Canvas への命令を積むまで）
// - frame  … それに 1 画素の読み戻しを足した時間。ラスタ化の完了まで待つので、実際の 1 フレームの重さに近い
// 時計は start から step（既定 1/60 秒）ずつ進める（renderAt なので onFrame も呼ばれる）。

import type { Stage } from './stage.ts';

export interface BenchOptions {
  frames: number;
  /** 始めの時刻（ms）。既定 0 */
  start?: number;
  /** 1 フレームの時間の刻み（ms）。既定 1000/60 */
  step?: number;
  /** 測る前に捨てるフレーム数。既定 20 */
  warmup?: number;
}

export interface BenchSummary {
  mean: number;
  p50: number;
  p95: number;
  max: number;
}

export interface BenchReport {
  frames: number;
  canvas: string;
  start: number;
  step: number;
  submitMs: BenchSummary;
  frameMs: BenchSummary;
}

export function summarize(xs: readonly number[]): BenchSummary {
  const v = [...xs].sort((a, b) => a - b);
  const pct = (p: number) => +(v[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0).toFixed(2);
  return {
    mean: +(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)).toFixed(2),
    p50: pct(0.5),
    p95: pct(0.95),
    max: pct(1),
  };
}

export function benchmark(stage: Stage, o: BenchOptions): BenchReport {
  const start = o.start ?? 0;
  const step = o.step ?? 1000 / 60;
  const warmup = o.warmup ?? 20;
  const ctx = stage.canvas.getContext('2d') as CanvasRenderingContext2D;
  const submit: number[] = [];
  const frame: number[] = [];
  for (let i = 0; i < o.frames + warmup; i++) {
    // ウォームアップは測る範囲の始めを繰り返す（測る範囲の絵を温める）
    const k = i < warmup ? i % Math.max(1, Math.min(warmup, o.frames)) : i - warmup;
    const t0 = performance.now();
    stage.renderAt(start + k * step);
    ctx.getImageData(0, 0, 1, 1);
    const t1 = performance.now();
    if (i >= warmup) {
      submit.push(stage.stats.renderMs);
      frame.push(t1 - t0);
    }
  }
  return {
    frames: frame.length,
    canvas: `${stage.canvas.width}x${stage.canvas.height}`,
    start,
    step,
    submitMs: summarize(submit),
    frameMs: summarize(frame),
  };
}
