// めくりの実際の入力での確認（WP-02 の証拠 gesture.txt を作る）。
//
//   node tools/capture/gesture.ts --out review/WP-02 [--port 5180]
//
// Playwright から本物の入力を送る：
// - タッチ：Chrome DevTools Protocol の Input.dispatchTouchEvent（ブラウザが pointer イベントに変える）
// - マウス：page.mouse（down / move / up）、ホイール：page.mouse.wheel、キー：page.keyboard
// そのうえで /lab/pager の window.__pager.state() を読み、数字で記録する。

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type CDPSession, type Page } from 'playwright';
import { ensureServer, ROOT, stopServer } from './server.ts';

interface PagerState {
  progress: number;
  target: number;
  unlocked: boolean;
  referenceDistance: number;
  scale: number;
  planes: { name: string; y: number; depth: number }[];
}

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'review/WP-02' },
    port: { type: 'string', default: process.env['YORIBI_PORT'] ?? '5180' },
  },
});
const port = Number(values.port);
const out = resolve(ROOT, values.out ?? 'review/WP-02');
mkdirSync(out, { recursive: true });

const lines: string[] = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};
let failures = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failures++;
  log(`  => ${ok ? 'OK' : 'NG'}  ${what}`);
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const state = (page: Page) =>
  page.evaluate(() => (window as unknown as { __pager: { state(): PagerState } }).__pager.state());
const f3 = (n: number) => n.toFixed(3);

/** 指で上下に動かす（CSS 画素）。steps 回に分け、間に stepMs 待つ。 */
async function touchDrag(
  cdp: CDPSession,
  x: number,
  y0: number,
  dy: number,
  steps: number,
  stepMs: number,
  onStep?: (i: number, y: number) => Promise<void>,
  holdMs = 0,
) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: y0, id: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    await sleep(stepMs);
    const y = y0 + (dy * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y, id: 1 }],
    });
    if (onStep) await onStep(i, y);
  }
  if (holdMs) await sleep(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** 離したあと、progress の動きを ms おきに n 回読む。 */
async function watch(page: Page, n: number, ms: number): Promise<number[]> {
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    await sleep(ms);
    xs.push((await state(page)).progress);
  }
  return xs;
}

async function open(page: Page, query: string) {
  await page.goto(`http://localhost:${port}/lab/pager?${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset['ready'] === '1', null, {
    timeout: 20_000,
  });
  await sleep(300);
}

const server = await ensureServer(port);
const browser = await chromium.launch();
try {
  // ---------------------------------------------------------------- タッチ（スマホ）
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await mobile.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await mobile.newCDPSession(page);
  // pointer イベントの種類を記録する（本当にタッチとして届いているか）
  await page.addInitScript(() => {
    const w = window as unknown as { __ptypes: string[] };
    w.__ptypes = [];
    window.addEventListener('pointerdown', (e) => w.__ptypes.push(e.pointerType), true);
  });

  log('# WP-02 めくりの実際の入力での確認');
  log('# Playwright 1.59.1 / Chromium headless。タッチは CDP の Input.dispatchTouchEvent、');
  log(
    '# マウスとホイールは page.mouse、キーは page.keyboard。数値は /lab/pager の window.__pager.state()。',
  );
  log('# progress … 連続値（1.25 は 2 枚目から 3 枚目へ 25%）。target … 止まる先のページ。');
  log('');

  await open(page, 'pages=6&lock=0');
  const s0 = await state(page);
  log(`画面 390x844（DPR 2）。設計空間 1 単位 = ${f3(s0.scale)} CSS 画素。`);
  log(`基準の層（キャラ、depth 0.6）が 1 枚で動く距離 = ${s0.referenceDistance.toFixed(1)} 単位`);
  log('');

  // (e) ドラッグ中、基準の層が指と同じ量だけ動く
  log('(e) ドラッグ中、基準の層（p0:chars）が指と同じ量だけ動くか（タッチ、ゆっくり 240px 上へ）');
  log('    指の移動（CSS px） | 指の移動（設計単位） | 層の移動（設計単位） | 差');
  let maxDiff = 0;
  await touchDrag(cdp, 200, 600, -240, 8, 40, async (_i, y) => {
    await sleep(30); // 描画が 1 フレーム進むのを待つ
    const s = await state(page);
    const chars = s.planes.find((p) => p.name === 'p0:chars');
    const fingerCss = y - 600;
    const fingerDesign = fingerCss / s.scale;
    const layer = chars?.y ?? NaN;
    maxDiff = Math.max(maxDiff, Math.abs(layer - fingerDesign));
    log(
      `    ${fingerCss.toFixed(0).padStart(6)} | ${fingerDesign.toFixed(1).padStart(9)} | ${layer.toFixed(1).padStart(9)} | ${(layer - fingerDesign).toFixed(2)}`,
    );
  });
  check(maxDiff < 0.5, `指と層のずれの最大 ${maxDiff.toFixed(3)} 単位（0.5 未満）`);
  const afterE = await watch(page, 1, 1200);
  log(
    `    （離したあと progress = ${f3(afterE[0] ?? NaN)}。動かした量が閾値 0.18 ページを越えたので次へ）`,
  );
  log('');

  // (a) 大きく弾くと次のページの境目で止まる
  await open(page, 'pages=6&lock=0');
  log('(a) 大きく弾く（タッチ、220px 上へ 96ms）→ 次の境目で止まるか');
  await touchDrag(cdp, 200, 650, -220, 6, 16);
  const tr = await watch(page, 18, 50);
  const sa = await state(page);
  log(`    離したあと 50ms おき: ${tr.map(f3).join(' ')}`);
  log(`    最大 ${f3(Math.max(...tr))}（行き過ぎ ${f3(Math.max(0, Math.max(...tr) - 1))} ページ）`);
  check(
    sa.progress === 1 && sa.target === 1,
    `止まった位置 progress=${sa.progress}、target=${sa.target}（ちょうど 1）`,
  );
  log('');

  // (b) 小さく動かして離すと元に戻る
  log('(b) 小さく動かして離す（タッチ、40px 上へ 400ms かけて）→ 元に戻るか');
  await touchDrag(cdp, 200, 650, -40, 10, 40);
  const sb1 = await state(page);
  const back = await watch(page, 14, 60);
  const sb = await state(page);
  log(`    離した直後 progress=${f3(sb1.progress)}、その後 60ms おき: ${back.map(f3).join(' ')}`);
  check(sb.progress === 1 && sb.target === 1, `戻った位置 progress=${sb.progress}（1 のまま）`);
  log('');

  // (d) 素早く 3 回弾くと、1 回につき 1 枚ずつ
  await open(page, 'pages=6&lock=0');
  log('(d) 素早く 3 回弾く（タッチ、各 200px 上へ 80ms、間 120ms）→ 1 回につき 1 枚ずつか');
  const targets: number[] = [];
  for (let k = 0; k < 3; k++) {
    await touchDrag(cdp, 200, 650, -200, 5, 16);
    await sleep(20);
    const s = await state(page);
    targets.push(s.target);
    log(`    ${k + 1} 回目を離した直後: progress=${f3(s.progress)} target=${s.target}`);
    await sleep(100);
  }
  await sleep(1200);
  const sd = await state(page);
  log(`    止まった位置 progress=${sd.progress}`);
  check(
    targets.join() === '1,2,3' && sd.progress === 3,
    `止まる先の列 ${targets.join(' → ')}、最後に 3 で止まる（1 回で 2 枚以上は進まない）`,
  );
  log('');

  // (c) 鍵つきのページへは進めず戻る
  await open(page, '');
  log('(c) 鍵つき（既定の 3 ページ。2 枚目 → 3 枚目に鍵）');
  await touchDrag(cdp, 200, 650, -220, 6, 16);
  await sleep(1200);
  log(`    まず 2 枚目へ: progress=${(await state(page)).progress}`);
  const pulled: number[] = [];
  await touchDrag(
    cdp,
    200,
    700,
    -500,
    12,
    40,
    async () => {
      pulled.push((await state(page)).progress);
    },
    200,
  );
  const ret = await watch(page, 16, 60);
  const sc = await state(page);
  log(`    500px 引っぱる間の progress: ${pulled.map(f3).join(' ')}`);
  log(
    `    （指は 1 枚ぶん以上動いたが、progress は 1 + 最大 ${f3(Math.max(...pulled) - 1)} で頭打ち＝抵抗）`,
  );
  log(`    離したあと 60ms おき: ${ret.map(f3).join(' ')}`);
  check(
    Math.max(...pulled) < 1.13 && sc.progress === 1 && sc.target === 1,
    `鍵の手前で戻る（最後 progress=${sc.progress}）`,
  );
  // 速く弾いても進まない
  await touchDrag(cdp, 200, 650, -260, 5, 16);
  await sleep(1200);
  check((await state(page)).progress === 1, '速く弾いても 3 枚目へ進まない');
  // 札を押すと外れる（見本用の操作）。札は設計空間 (540, 1960) 付近
  const s1 = await state(page);
  const vis = await page.evaluate(() =>
    (window as unknown as { __pager: { visible(): { y: number } } }).__pager.visible(),
  );
  const tagY = (1960 - vis.y) * s1.scale;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 195, y: tagY, id: 1 }],
  });
  await sleep(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(100);
  const su = await state(page);
  log(`    札に触れる（CSS ${195}, ${tagY.toFixed(0)}）→ unlocked=${su.unlocked}`);
  await touchDrag(cdp, 200, 650, -220, 6, 16);
  await sleep(1200);
  check(su.unlocked && (await state(page)).progress === 2, '鍵が外れたあとは 3 枚目へ進める');
  const ptypes = await page.evaluate(() => (window as unknown as { __ptypes: string[] }).__ptypes);
  log(
    `    この画面で受け取った pointerdown の種類: ${[...new Set(ptypes)].join(', ')}（${ptypes.length} 回）`,
  );
  log('');
  if (errors.length) log(`ページのエラー: ${errors.join(' / ')}`);
  await mobile.close();

  // ---------------------------------------------------------------- マウス・ホイール・キー（PC）
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dp = await desk.newPage();
  await dp.addInitScript(() => {
    const w = window as unknown as { __ptypes: string[] };
    w.__ptypes = [];
    window.addEventListener('pointerdown', (e) => w.__ptypes.push(e.pointerType), true);
  });
  await open(dp, 'pages=6&lock=0');
  log('マウス（1280x800）');
  await dp.mouse.move(640, 500);
  await dp.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await dp.mouse.move(640, 500 - i * 30);
    await sleep(16);
  }
  await dp.mouse.up();
  await sleep(1200);
  const m1 = await state(dp);
  check(m1.progress === 1, `マウスで弾く（180px 上へ約 100ms）→ progress=${m1.progress}`);
  await dp.mouse.move(640, 400);
  await dp.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await dp.mouse.move(640, 400 - i * 3);
    await sleep(40);
  }
  await dp.mouse.up();
  await sleep(1200);
  check(
    (await state(dp)).progress === 1,
    `マウスで少し動かして離す（30px）→ 戻る progress=${(await state(dp)).progress}`,
  );
  const dtypes = await dp.evaluate(() => (window as unknown as { __ptypes: string[] }).__ptypes);
  log(`    pointerdown の種類: ${[...new Set(dtypes)].join(', ')}`);
  log('');

  log('ホイール');
  for (let i = 0; i < 12; i++) {
    await dp.mouse.wheel(0, 60);
    await sleep(15);
  }
  await sleep(1200);
  check(
    (await state(dp)).progress === 2,
    `12 回の連続したホイール（1 動作）→ 1 枚だけ進む progress=${(await state(dp)).progress}`,
  );
  await sleep(300);
  await dp.mouse.wheel(0, -100);
  await sleep(1200);
  check(
    (await state(dp)).progress === 1,
    `間を空けて上へ 1 回 → 1 枚戻る progress=${(await state(dp)).progress}`,
  );
  log('');

  log('キー');
  const keys: [string, number][] = [
    ['ArrowDown', 2],
    ['Space', 3],
    ['PageDown', 4],
    ['ArrowUp', 3],
    ['PageUp', 2],
  ];
  for (const [k, want] of keys) {
    await dp.keyboard.press(k);
    await sleep(1150);
    const p = (await state(dp)).progress;
    check(p === want, `${k} → progress=${p}`);
  }
  await desk.close();
} finally {
  await browser.close();
  if (server) stopServer(server);
}

log('');
log(failures === 0 ? '結果：すべて OK' : `結果：NG が ${failures} 件`);
writeFileSync(join(out, 'gesture.txt'), `${lines.join('\n')}\n`);
process.exit(failures === 0 ? 0 : 1);
