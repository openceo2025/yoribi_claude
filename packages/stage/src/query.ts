// 見本画面の URL の約束：?t=<ms>&seed=<n>&freeze=1&debug=1
//
// - t      … その時刻から始める（freeze なら、その瞬間で止めて描く）
// - seed   … 乱数の seed
// - freeze … 1 なら時計を進めない
// - debug  … 1 / all ですべて、または joints,pivots,bounds,planes の組み合わせ
// - fps    … 全体のコマ打ち（12 など）。smooth でなめらか

import type { FrameRate } from './anim.ts';
import type { DebugFlags } from './render/canvas2d.ts';

export interface StageQuery {
  t: number | undefined;
  seed: number | undefined;
  freeze: boolean;
  debug: DebugFlags | undefined;
  frameRate: FrameRate | undefined;
  params: URLSearchParams;
}

export function parseStageQuery(search: string): StageQuery {
  const params = new URLSearchParams(search);
  const num = (k: string) => {
    const v = params.get(k);
    if (v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const d = params.get('debug');
  let debug: DebugFlags | undefined;
  if (d !== null && d !== '0') {
    const all = d === '' || d === '1' || d === 'all';
    const set = new Set(d.split(','));
    debug = {
      joints: all || set.has('joints'),
      pivots: all || set.has('pivots'),
      bounds: all || set.has('bounds'),
      planes: all || set.has('planes'),
    };
  }
  const fpsRaw = params.get('fps');
  const frameRate: FrameRate | undefined =
    fpsRaw === null ? undefined : fpsRaw === 'smooth' ? null : (num('fps') ?? undefined);
  return {
    t: num('t'),
    seed: num('seed'),
    freeze: params.get('freeze') === '1',
    debug,
    frameRate,
    params,
  };
}
