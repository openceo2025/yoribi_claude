// 見本画面（/lab/*）の共通の初期化。
//
// ★ 見本画面は、URL の指定を必ず labQuery()（または labSearch()）で読む。location.search を直接読まない。
//   globalThis.__labQuery（"scene=day1&t=0" のような文字列）が置かれていれば、そちらを優先する。
//   URL のクエリを使えない場所（1 枚の HTML の中で見本を切り替える確認用ページ）に載せるため。
//
// 使い方：
//
//   const q = labQuery();
//   const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#d9d5cc' });
//   build(stage);
//   return runLab(stage, q, { before: fontsAndImages });   // useEffect の片付けで呼ぶ関数を返す
//
// URL の約束（どの見本画面でも同じ）：
//   t=<ms>        その時刻から始める
//   freeze=1      その瞬間で止めて 1 枚だけ描く（時計を進めない）
//   seed=<n>      乱数の seed
//   fps=12|8|smooth、debug=1|joints,bounds,...   （parseStageQuery と同じ）
//   bench=<n>     n フレームを描いて 1 フレームの時間を測り、window.__captureReport に置く
//                 （t から 1/60 秒ずつ。npm run capture がその JSON を出力する）
//   trace=1       bench にフレームごとの記録を足す
//   cache=0       node.cache を使わない（焼かずに毎フレーム描く。焼いた絵と比べるとき）
//   cull=0        見えていない Node も描く（比べるとき）
//   export=1      画面の大きさに関係なく 1080×1920 の画素で描く（ブラウザの中の録画用）
//
// 撮影の道具との約束：
//   document.documentElement.dataset.ready = '1'   描く準備ができた（フォントと画像の読み込みが済んだ）
//   window.__labRender(t)                           時刻 t の絵を 1 枚描く（同期）。連番の書き出し
//                                                    （npm run capture -- --frames 30 --seconds 6）が使う
//   window.__labRecord(seconds)                     ブラウザの中で録画して { bytes, type } を返す

import {
  benchmark,
  parseStageQuery,
  recordCanvas,
  type Stage,
  type StageOptions,
  type StageQuery,
} from '@yoribi/stage';

interface LabGlobals {
  __labQuery?: string;
  __labRender?: (t: number) => void;
  __labRecord?: (seconds: number) => Promise<{ bytes: number; type: string }>;
  __captureReport?: unknown;
}

const g = globalThis as unknown as LabGlobals;

/** 見本画面の指定の文字列（"?" を含まない）。__labQuery があればそれ、なければ location.search。 */
export function labSearch(): string {
  const s = g.__labQuery ?? (typeof location !== 'undefined' ? location.search : '');
  return s.replace(/^\?/, '');
}

/** 見本画面の指定を読む。見本画面はこれ以外の方法で URL を読まない。 */
export function labQuery(): StageQuery {
  return parseStageQuery(labSearch());
}

/** 数の指定（なければ fallback）。 */
export function labNumber(q: StageQuery, key: string, fallback: number): number;
export function labNumber(q: StageQuery, key: string): number | undefined;
export function labNumber(q: StageQuery, key: string, fallback?: number): number | undefined {
  const v = q.params.get(key);
  if (v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Stage の生成に渡す、URL の約束から決まる設定。 */
export function labStageOptions(
  q: StageQuery,
): Pick<StageOptions, 'seed' | 'frameRate' | 'debug' | 'fixedSize'> {
  return {
    seed: q.seed ?? 1,
    frameRate: q.frameRate ?? null,
    ...(q.debug ? { debug: q.debug } : {}),
    ...(q.params.get('export') === '1' ? { fixedSize: { width: 1080, height: 1920 } } : {}),
  };
}

export interface RunLabOptions {
  /** 描く前に待つもの（画像、フォント） */
  before?: Promise<unknown>;
  /** bench の結果に足す値 */
  report?: () => Record<string, unknown>;
  /**
   * 時計の代わりに、自分で始める（rig の advance など）。
   * 渡すと stage.run を呼ばない。
   */
  start?: (stage: Stage, q: StageQuery) => void;
}

/**
 * 見本画面を走らせる：待つものを待ち、計測か再生をして、準備ができた合図を出す。
 * 戻り値は片付けの関数（stage.destroy も呼ぶ）。
 */
export function runLab(stage: Stage, q: StageQuery, o: RunLabOptions = {}): () => void {
  let cancelled = false;
  // 書き出し用の固定の画素数のときは、画面では縦横比を保って見せる
  if (stage.fixedSize) stage.canvas.style.objectFit = 'contain';
  stage.renderer.caching = q.params.get('cache') !== '0';
  stage.renderer.culling = q.params.get('cull') !== '0';
  const go = async () => {
    if (o.before) await o.before;
    if (cancelled) return;
    g.__labRender = (t: number) => {
      stage.stop();
      stage.renderAt(t);
    };
    g.__labRecord = async (seconds: number) => {
      const blob = await recordCanvas(stage, { seconds, fps: 30 });
      return { bytes: blob.size, type: blob.type };
    };
    const bench = Number(q.params.get('bench') ?? 0);
    if (bench > 0) {
      const report = benchmark(stage, {
        frames: bench,
        start: q.t ?? 0,
        trace: q.params.get('trace') === '1',
      });
      g.__captureReport = { ...report, ...(o.report?.() ?? {}) };
      stage.renderAt(q.t ?? 0);
    } else if (o.start) {
      o.start(stage, q);
    } else {
      stage.run({ t: q.t ?? 0, freeze: q.freeze });
    }
    document.documentElement.dataset['ready'] = '1';
  };
  void go();
  return () => {
    cancelled = true;
    delete g.__labRender;
    delete g.__labRecord;
    stage.destroy();
  };
}

/** 画像を読み込む（見本画面の写真）。 */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`画像を読めない: ${url}`));
    img.src = url;
  });
}
