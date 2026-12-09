// 書き出し（ブラウザの中）：canvas を録画する。
//
//   const stage = new Stage({ canvas, fixedSize: { width: 1080, height: 1920 } }); // 1080×1920 で描く
//   const blob = await recordCanvas(stage, { seconds: 6, fps: 30 });
//
// - canvas.captureStream と MediaRecorder を使う。実時間で録るので、端末が遅いとコマが落ちる。
//   コマを落とさずに書き出す決定的な経路は、道具の側の連番（npm run capture -- --frames 30 ...）。
// - 録画の間は stage を実時間で回す（start / stop は自分でやる）。
// - 形式はブラウザが選べるもの（Chromium なら webm/vp9 か vp8）。mp4 にするのは道具の側（ffmpeg）。

import type { Stage } from './stage.ts';

export interface RecordOptions {
  seconds: number;
  /** 既定 30 */
  fps?: number;
  /** 既定 8 Mbps */
  bitsPerSecond?: number;
  /** 録り始める時刻（ms）。既定は時計のいまの時刻 */
  t?: number;
}

export function recordingMimeType(): string {
  const cands = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  if (typeof MediaRecorder === 'undefined') return '';
  return cands.find((c) => MediaRecorder.isTypeSupported(c)) ?? '';
}

export async function recordCanvas(stage: Stage, o: RecordOptions): Promise<Blob> {
  const fps = o.fps ?? 30;
  const mimeType = recordingMimeType();
  if (!mimeType) throw new Error('recordCanvas: このブラウザは MediaRecorder で録画できない');
  const stream = stage.canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: o.bitsPerSecond ?? 8_000_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  const wasRunning = stage.running;
  stage.stop();
  stage.renderAt(o.t ?? stage.clock.time);
  rec.start(250);
  stage.start();
  await new Promise((r) => setTimeout(r, o.seconds * 1000));
  rec.stop();
  await done;
  if (!wasRunning) stage.stop();
  for (const tr of stream.getTracks()) tr.stop();
  return new Blob(chunks, { type: mimeType.split(';')[0] ?? 'video/webm' });
}
