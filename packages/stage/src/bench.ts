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
  /** フレームごとの記録（時刻、時間、焼いた回数）も返す */
  trace?: boolean;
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
  /** 1 フレームあたりの平均：描いた Node、見えないので飛ばした Node、焼いた画像を置いた回数。焼いた回数の合計と、焼いた画像の画素の最大 */
  draws: {
    drawn: number;
    culled: number;
    cacheHits: number;
    bakes: number;
    bakeReasons: { first: number; content: number; region: number; settle: number };
    cachePixelsMax: number;
  };
  /** trace のとき：[時刻 ms, 1 フレームの時間 ms, 焼いた回数] */
  trace?: [number, number, number][];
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
  const draws = { drawn: 0, culled: 0, cacheHits: 0, bakes: 0, cachePixelsMax: 0 };
  const reasons = { first: 0, content: 0, region: 0, settle: 0 };
  const trace: [number, number, number][] = [];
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
      const st = stage.renderer.stats;
      draws.drawn += st.drawn;
      draws.culled += st.culled;
      draws.cacheHits += st.cacheHits;
      draws.bakes += st.bakes;
      if (o.trace) trace.push([Math.round(start + k * step), +(t1 - t0).toFixed(1), st.bakes]);
      reasons.first += st.bakeFirst;
      reasons.content += st.bakeContent;
      reasons.region += st.bakeRegion;
      reasons.settle += st.bakeSettle;
      draws.cachePixelsMax = Math.max(draws.cachePixelsMax, st.cachePixels);
    }
  }
  return {
    frames: frame.length,
    canvas: `${stage.canvas.width}x${stage.canvas.height}`,
    start,
    step,
    submitMs: summarize(submit),
    frameMs: summarize(frame),
    draws: {
      drawn: +(draws.drawn / Math.max(1, frame.length)).toFixed(1),
      culled: +(draws.culled / Math.max(1, frame.length)).toFixed(1),
      cacheHits: +(draws.cacheHits / Math.max(1, frame.length)).toFixed(1),
      bakes: draws.bakes,
      bakeReasons: reasons,
      cachePixelsMax: draws.cachePixelsMax,
    },
    ...(o.trace ? { trace } : {}),
  };
}
