// 関門 G1 の確認用ページ（dist-gate）を、アーティファクトに近い条件で確かめる。
//
//   npm run build:gate && npm run check:gate -- [--out review/WP-03G] [--port 5185] [--shots] [--append]
//
// - dist-gate を深い階層（/x/y/z/）の下で、厳しい CSP を付けて配信する（tools/gate/serve.ts）。
// - Playwright（スマホ 390×844・DPR 2・タッチ）で開き、外部への通信、コンソールのエラー、
//   CSP の違反、見比べる面、帯の 1 枚ずつの止まり方（本物のタッチで横に送る）、触る面の開閉、
//   hash での直接の表示、触る面の中での本物のタッチのドラッグでのめくりを確かめる。
// - 結果は checks.txt（--append で追記）。--shots で画面の画像と gesture.txt も出す。

import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright';
import { summarize, type GateManifest } from './manifest.ts';
import { DIST, ROOT, serveGate, STRICT_CSP } from './serve.ts';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'review/WP-03G' },
    port: { type: 'string', default: '5185' },
    shots: { type: 'boolean', default: false },
    append: { type: 'boolean', default: false },
    label: { type: 'string', default: '' },
  },
});
const out = resolve(ROOT, values.out ?? 'review/WP-03G');
mkdirSync(out, { recursive: true });
const port = Number(values.port);
const PREFIX = '/x/y/z/';
const ORIGIN = `http://127.0.0.1:${port}`;
const BASE = `${ORIGIN}${PREFIX}index.html`;

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('apps/web/dist-gate/index.html が無い。先に npm run build:gate');
  process.exit(2);
}
const manifest = JSON.parse(
  readFileSync(join(ROOT, 'apps', 'web', 'dist-gate.files.json'), 'utf8'),
) as GateManifest;

const lines: string[] = [];
const glines: string[] = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};
const glog = (s = '') => {
  glines.push(s);
  console.log(`  [gesture] ${s}`);
};
let failures = 0;
const check = (ok: boolean, what: string, to: (s: string) => void = log) => {
  if (!ok) failures++;
  to(`  => ${ok ? 'OK' : 'NG'}  ${what}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- 観測

interface Watch {
  external: string[];
  failed: string[];
  errors: string[];
  csp: string[];
  requests: number;
}
const watch: Watch = { external: [], failed: [], errors: [], csp: [], requests: 0 };

function observe(page: Page) {
  page.on('request', (r) => {
    const u = r.url();
    watch.requests++;
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    if (!u.startsWith(`${ORIGIN}/`)) watch.external.push(u);
  });
  page.on('requestfailed', (r) => {
    // 動画の読み込みを途中で止めたもの（ページを閉じた、preload の打ち切り）は数えない
    const why = r.failure()?.errorText ?? '';
    if (/ERR_ABORTED/.test(why) && /\.(mp4|webm)$/.test(r.url())) return;
    watch.failed.push(`${r.url()} (${why})`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) watch.failed.push(`${r.url()} (${r.status()})`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') watch.errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => watch.errors.push(`pageerror: ${e.message}`));
}

async function mobile(browser: Awaited<ReturnType<typeof chromium.launch>>) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __csp: string[]; __ptypes: string[] };
    w.__csp = [];
    w.__ptypes = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
    window.addEventListener(
      'pointerdown',
      (e) => w.__ptypes.push(`${e.pointerType}:${(e.target as Element).tagName.toLowerCase()}`),
      true,
    );
  });
  return ctx;
}

async function cspOf(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
}

async function ready(page: Page, timeout = 20_000) {
  await page.waitForFunction(() => document.documentElement.dataset['ready'] === '1', null, {
    timeout,
  });
  await sleep(250);
}

async function touchDrag(
  cdp: CDPSession,
  from: [number, number],
  to: [number, number],
  steps: number,
  stepMs: number,
  onStep?: (i: number) => Promise<void>,
) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: from[0], y: from[1], id: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    await sleep(stepMs);
    const u = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: from[0] + (to[0] - from[0]) * u, y: from[1] + (to[1] - from[1]) * u, id: 1 },
      ],
    });
    if (onStep) await onStep(i);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

interface StripState {
  scrollLeft: number;
  width: number;
  current: string;
  pageTop: number;
}
const stripState = (page: Page, key: string) =>
  page.evaluate((k): StripState => {
    const sec = document.querySelector(`[data-strip="${k}"]`);
    const s = sec?.querySelector<HTMLElement>('.strip');
    const cur = sec?.querySelector<HTMLElement>('.where-name');
    return {
      scrollLeft: s?.scrollLeft ?? NaN,
      width: s?.clientWidth ?? NaN,
      current: cur?.dataset['current'] ?? '',
      pageTop: s?.getBoundingClientRect().top ?? NaN,
    };
  }, key);

/** 帯の横の位置が 500ms 動かなくなるまで待つ（離してから少なくとも 500ms、最大 4 秒） */
async function settle(page: Page, key: string): Promise<StripState> {
  await sleep(500);
  let last = await stripState(page, key);
  let still = 0;
  for (let i = 0; i < 70 && still < 10; i++) {
    await sleep(50);
    const s = await stripState(page, key);
    still = Math.abs(s.scrollLeft - last.scrollLeft) < 0.5 ? still + 1 : 0;
    last = s;
  }
  return last;
}

const hashOf = (page: Page) => page.evaluate(() => location.hash);

// ---------------------------------------------------------------- 本体

const server = await serveGate({ port, prefix: PREFIX, csp: true });
const browser = await chromium.launch();
try {
  const media = process.env['GATE_MEDIA_ROOT'];
  log(`# WP-03G 確認用ページの確認${values.label ? `（${values.label}）` : ''}`);
  log(`# Playwright 1.59.1 / Chromium headless、スマホ 390x844・DPR 2・タッチ。`);
  log(`# 配信: ${BASE}（深い階層の下）`);
  log(`# CSP: ${STRICT_CSP}`);
  log(`# 素材: ${media ? `${media}/review/WP-03*（確認用の仮の素材）` : 'review/WP-03*'}`);
  log(
    `# 出力: ${manifest.count} ファイル、${(manifest.bytes / 1024 / 1024).toFixed(2)} MB、公開 ${manifest.publishes} 回`,
  );
  log('');

  const ctx: BrowserContext = await mobile(browser);
  const page = await ctx.newPage();
  observe(page);
  const cdp = await ctx.newCDPSession(page);

  // ---- 1. 見比べる面
  log('1. 見比べる面');
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('.page');
  await page.evaluate(() => document.fonts.ready);
  await sleep(400);
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    strips: document.querySelectorAll('.strip').length,
    slides: document.querySelectorAll('.slide').length,
    pending: document.querySelectorAll('.pending').length,
    tries: document.querySelectorAll('button.try, button.plan-btn').length,
    font: getComputedStyle(document.body).fontFamily,
    fontLoaded: document.fonts.check('16px "Zen Maru Gothic"', '絵の方向'),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    title: document.title,
    search: document.querySelector('meta[name="claude:search"]')?.getAttribute('content') ?? '',
  }));
  log(`  title: ${layout.title}`);
  log(`  claude:search: ${layout.search.length} 字`);
  check(layout.title === 'YORIBI 絵の方向 3 案', '<title> が短い名前');
  check(layout.search.length > 0 && layout.search.length <= 600, 'claude:search が 600 字以内');
  check(
    layout.scrollWidth <= layout.innerWidth,
    `ページ全体が横にスクロールしない（scrollWidth ${layout.scrollWidth} ≤ 幅 ${layout.innerWidth}）`,
  );
  check(
    layout.strips === 9 && layout.slides === 27,
    `帯 ${layout.strips} 本、絵 ${layout.slides} 枚（9 場面 × 3 案）`,
  );
  check(layout.fontLoaded, `同梱のフォント（Zen Maru Gothic）が使える。地の色 ${layout.bodyBg}`);
  log(`  「触ってみる」の部品: ${layout.tries} 個。準備中の紙: ${layout.pending} 枚`);

  // 下まで送り、遅延読み込みの画像をすべて読ませてから、壊れた画像を数える
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 600) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await sleep(60);
  }
  // 帯の 2 枚目・3 枚目も読ませる
  await page.evaluate(() => {
    for (const img of document.querySelectorAll('img')) img.loading = 'eager';
  });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, {
    timeout: 15_000,
  });
  await sleep(300);
  const imgs = await page.evaluate(() => ({
    total: document.images.length,
    broken: [...document.images].filter((i) => i.naturalWidth === 0).map((i) => i.src),
    videos: document.querySelectorAll('video').length,
    pending: [...document.querySelectorAll<HTMLElement>('.pending')].map(
      (p) => p.dataset['pending'],
    ),
  }));
  check(
    imgs.broken.length === 0,
    `壊れた画像 0 枚（画像 ${imgs.total} 枚、動画 ${imgs.videos} 本）`,
  );
  check(
    imgs.pending.length + imgs.total - 1 + imgs.videos === 27,
    `無い素材はすべて「準備中」の紙（${imgs.pending.length} 枚）。画像・動画・準備中で 27 枠を埋める`,
  );
  log(`  準備中: ${imgs.pending.join(' ')}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  log('');

  // ---- 2. 横に送る帯（本物のタッチ）
  log('2. 横に送る帯（六人の帯。CDP の Input.dispatchTouchEvent で本物のタッチ）');
  const first = 'cast';
  // 帯の絵の上が画面の中に来るように
  await page.evaluate(() => {
    document.querySelector('[data-strip="cast"]')?.scrollIntoView({ block: 'start' });
  });
  await sleep(300);
  let st = await stripState(page, first);
  const y = Math.min(700, st.pageTop + 200);
  log(
    `  はじめ: scrollLeft=${st.scrollLeft}、幅=${st.width}、いま=${st.current}（指は y=${y.toFixed(0)} の高さ）`,
  );
  check(st.current === 'a' && st.scrollLeft === 0, 'はじめは A');
  await touchDrag(cdp, [320, y], [80, y], 8, 16);
  const trace: number[] = [];
  for (let i = 0; i < 10; i++) {
    trace.push(Math.round((await stripState(page, first)).scrollLeft));
    await sleep(100);
  }
  st = await settle(page, first);
  log(`  左へ 240px 送る → scrollLeft=${st.scrollLeft}、いま=${st.current}`);
  log(`    離したあと 100ms おきの scrollLeft: ${trace.join(' ')}`);
  check(
    Math.abs(st.scrollLeft - st.width) < 1.5 && st.current === 'b',
    '1 枚ぶんで止まり、いまの案が B と出る',
  );
  await touchDrag(cdp, [220, y], [170, y], 6, 40);
  st = await settle(page, first);
  log(`  少しだけ（50px）送って離す → scrollLeft=${st.scrollLeft}、いま=${st.current}`);
  check(Math.abs(st.scrollLeft - st.width) < 1.5, '途中では止まらず、B に戻る');
  await touchDrag(cdp, [380, y], [10, y], 4, 16);
  st = await settle(page, first);
  log(`  強く 370px はじく → scrollLeft=${st.scrollLeft}、いま=${st.current}`);
  check(
    Math.abs(st.scrollLeft - 2 * st.width) < 1.5 && st.current === 'c',
    '1 枚ずつ止まる（scroll-snap-stop: always。B を飛ばさず C）',
  );
  await page.locator('[data-strip="cast"] button[aria-label="前の案へ"]').click();
  st = await settle(page, first);
  check(
    st.current === 'b' && Math.abs(st.scrollLeft - st.width) < 1.5,
    `「前へ」で B（scrollLeft=${st.scrollLeft}）`,
  );
  const top0 = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowRight');
  st = await settle(page, first);
  check(st.current === 'c', `→ キーで C（scrollLeft=${st.scrollLeft}）`);
  await page.keyboard.press('ArrowLeft');
  st = await settle(page, first);
  const top1 = await page.evaluate(() => window.scrollY);
  check(st.current === 'b', `← キーで B（scrollLeft=${st.scrollLeft}）`);
  check(Math.abs(top1 - top0) < 2, `横に送っても縦の位置は動かない（${top0} → ${top1}）`);
  const nobar = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  check(nobar, '帯を送ったあとも、ページ全体は横にスクロールしない');
  if (values.shots) await page.screenshot({ path: join(out, 'compare-scrolled.png') });
  log('');

  // ---- 3. 触る面の開閉と切り替え
  log('3. 触る面（「触ってみる」→ 切り替え → 閉じる）');
  // 昼 1 の帯の見出しのあたりまで下へ送ってから、そこの「触ってみる」（A）を押す
  await page.evaluate(() => {
    document.querySelector('[data-strip="day1"]')?.scrollIntoView({ block: 'start' });
  });
  await sleep(300);
  const before = await page.evaluate(() => window.scrollY);
  await page.locator('[data-strip="day1"] .slide[data-plan="a"] button.try').tap();
  await ready(page);
  let h = await hashOf(page);
  const touch = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.touch canvas');
    const r = c?.getBoundingClientRect();
    const bar = [...document.querySelectorAll<HTMLElement>('.touch-bar button')].map((b) => {
      const br = b.getBoundingClientRect();
      return { t: b.textContent, w: br.width, h: br.height, bottom: br.bottom };
    });
    return {
      canvas: r ? { w: r.width, h: r.height } : null,
      bar,
      q: (globalThis as unknown as { __labQuery?: string }).__labQuery,
      inert: document.querySelector('.page')?.hasAttribute('inert'),
      overflow: getComputedStyle(document.documentElement).overflow,
    };
  });
  log(`  hash=${h}、__labQuery="${touch.q}"、canvas ${touch.canvas?.w}x${touch.canvas?.h}`);
  check(/^#[abc]-day$/.test(h), '「触ってみる」で触る面が開き、hash に写る');
  check(touch.canvas?.w === 390 && touch.canvas.h === 844, '見本画面が画面いっぱい');
  check(
    touch.inert === true && touch.overflow === 'hidden',
    '下のページは止まっている（inert、overflow hidden）',
  );
  const small = touch.bar.filter((b) => b.w < 44 || b.h < 44);
  check(
    small.length === 0,
    `切り替えの部品 ${touch.bar.length} 個、すべて 44px 以上（${touch.bar.map((b) => `${b.t} ${Math.round(b.w)}x${Math.round(b.h)}`).join('、')}）`,
  );
  log(
    `  部品の下端 ${Math.max(...touch.bar.map((b) => b.bottom)).toFixed(0)}px（画面の高さ 844px の上の端だけ）`,
  );

  // A の昼に切り替えて撮る
  await page.locator('.touch-bar button[aria-label^="A"]').tap();
  await ready(page);
  if (values.shots) await page.screenshot({ path: join(out, 'touch.png') });
  const steps: [string, string, string][] = [
    ['.touch-bar button:text-is("夜")', '#a-night', 'demo=night'],
    ['.touch-bar button[aria-label^="B"]', '#b-night', 'demo=night'],
    ['.touch-bar button:text-is("六人")', '#b-cast', 'scene=cast'],
    ['.touch-bar button[aria-label^="C"]', '#c-cast', 'scene=cast'],
    ['.touch-bar button:text-is("昼")', '#c-day', ''],
  ];
  for (const [sel, want, q] of steps) {
    await page.locator(sel).tap();
    await ready(page);
    h = await hashOf(page);
    const s = await page.evaluate(() => ({
      q: (globalThis as unknown as { __labQuery?: string }).__labQuery,
      view: document.querySelector<HTMLElement>('.touch')?.dataset['view'],
      canvases: document.querySelectorAll('.touch canvas').length,
    }));
    check(
      h === want && s.q === q && s.canvases === 1,
      `切り替え → ${h}（__labQuery="${s.q}"、載っている見本 ${s.view}、canvas ${s.canvases} 枚）`,
    );
  }
  await page.locator('.touch-bar button:text-is("閉じる")').tap();
  await sleep(400);
  h = await hashOf(page);
  const after = await page.evaluate(() => ({
    y: window.scrollY,
    touch: document.querySelectorAll('.touch').length,
    inert: document.querySelector('.page')?.hasAttribute('inert'),
  }));
  check(
    h === '#compare' && after.touch === 0 && after.inert === false,
    `閉じると見比べる面へ戻る（hash=${h}）`,
  );
  check(Math.abs(after.y - before) < 2, `縦の位置も元のまま（${before} → ${after.y}）`);
  // 戻るボタン
  await page.locator('button.plan-btn').first().scrollIntoViewIfNeeded();
  await page.locator('button.plan-btn').nth(1).tap();
  await ready(page);
  h = await hashOf(page);
  await page.goBack();
  await sleep(500);
  const back = await page.evaluate(() => ({
    h: location.hash,
    touch: document.querySelectorAll('.touch').length,
  }));
  check(
    h === '#b-day' && back.touch === 0,
    `ブラウザの「戻る」で触る面が閉じる（${h} → ${back.h || '(なし)'}）`,
  );
  // Esc
  await page.locator('button.plan-btn').nth(2).tap();
  await ready(page);
  await page.keyboard.press('Escape');
  await sleep(300);
  check((await page.locator('.touch').count()) === 0, 'Esc で閉じる');
  const csp1 = await cspOf(page);
  log('');

  // ---- 4. hash での直接の表示
  log('4. hash で直接開く');
  const direct: [string, string | null][] = [
    ['compare', null],
    ['a-day', 'style-a?'],
    ['b-night', 'style-b?demo=night'],
    ['c-cast', 'style-c?scene=cast'],
    ['pager', 'pager?'],
  ];
  const csp2: string[] = [];
  for (const [hash, view] of direct) {
    const p = await ctx.newPage();
    observe(p);
    await p.goto(`${BASE}#${hash}`, { waitUntil: 'load' });
    if (view) await ready(p);
    else await p.waitForSelector('.page');
    const got = await p.evaluate(() => ({
      view: document.querySelector<HTMLElement>('.touch')?.dataset['view'] ?? null,
      page: !!document.querySelector('.page:not([inert])'),
      scrollY: window.scrollY,
    }));
    check(
      view ? got.view === view : got.view === null && got.page && got.scrollY === 0,
      `#${hash} → ${got.view ?? '見比べる面'}`,
    );
    csp2.push(...(await cspOf(p)));
    await p.close();
  }
  log('');

  // ---- 5. 触る面の中での、本物のタッチのドラッグでのめくり
  glog('# WP-03G 触る面の中での、本物のタッチのドラッグ');
  glog(`# ${BASE}#pager（確認用ページの触る面に載せた /lab/pager。Pager は packages/stage）`);
  glog('# タッチは CDP の Input.dispatchTouchEvent（ブラウザが pointer イベントに変える）。');
  glog('# progress は window.__pager.state()。1 = 2 枚目。');
  glog('');
  const pp = await ctx.newPage();
  observe(pp);
  const pcdp = await ctx.newCDPSession(pp);
  await pp.goto(`${BASE}#pager`, { waitUntil: 'load' });
  await ready(pp);
  const pstate = () =>
    pp.evaluate(() =>
      (
        window as unknown as { __pager: { state(): { progress: number; target: number } } }
      ).__pager.state(),
    );
  glog(`はじめ: progress=${(await pstate()).progress}`);
  // (1) 画面の中ほどから上へ 240px
  let mid = NaN;
  await touchDrag(pcdp, [195, 620], [195, 380], 10, 24, async (i) => {
    if (i === 6) {
      await sleep(40);
      mid = (await pstate()).progress;
      if (values.shots) await pp.screenshot({ path: join(out, 'pager-in-gate.png') });
    }
  });
  await sleep(1200);
  let ps = await pstate();
  glog(
    `(1) 画面の中ほど（195, 620）から上へ 240px：ドラッグの途中 progress=${mid.toFixed(3)}、離したあと progress=${ps.progress}`,
  );
  check(
    mid > 0.05 && mid < 1 && ps.progress === 1,
    'ドラッグで紙がついてきて、2 枚目で止まる',
    glog,
  );
  // (2) 切り替えの部品の並びの、部品の無い隙間（上の端）から下へ
  const gap = await pp.evaluate(() => {
    const groups = [...document.querySelectorAll<HTMLElement>('.touch-group')].map((g) =>
      g.getBoundingClientRect(),
    );
    const left = groups[0];
    const right = groups[1];
    if (!left || !right) return null;
    return { x: (left.right + right.left) / 2, y: (left.top + left.bottom) / 2 };
  });
  if (gap) {
    const target = await pp.evaluate(
      ([x, yy]) => document.elementFromPoint(x, yy)?.tagName.toLowerCase(),
      [gap.x, gap.y] as const,
    );
    await touchDrag(pcdp, [gap.x, gap.y], [gap.x, gap.y + 260], 10, 24);
    await sleep(1200);
    ps = await pstate();
    glog(
      `(2) 上の端の、部品と部品の隙間（${gap.x.toFixed(0)}, ${gap.y.toFixed(0)}。そこにあるのは <${target}>）から下へ 260px：progress=${ps.progress}`,
    );
    check(
      target === 'canvas' && ps.progress === 0,
      '部品の隙間のドラッグも、めくりに届く（1 枚目へ戻る）',
      glog,
    );
  }
  // (3) 部品の上から始めたドラッグは部品のもの（めくりは動かない、面も変わらない）
  const close = await pp.locator('.touch-bar button:text-is("閉じる")').boundingBox();
  if (close) {
    const cx = close.x + close.width / 2;
    const cy = close.y + close.height / 2;
    await touchDrag(pcdp, [cx, cy], [cx, cy + 300], 10, 24);
    await sleep(800);
    const still = await pp.evaluate(() => location.hash);
    ps = await pstate();
    glog(`(3) 「閉じる」の上から下へ 300px ずらして離す：progress=${ps.progress}、hash=${still}`);
    check(
      ps.progress === 0 && still === '#pager',
      '部品の上で始めたドラッグは絵を動かさず、ずらして離せば押したことにもならない',
      glog,
    );
  }
  // (4) 速く 3 回はじく
  const targets: number[] = [];
  for (let k = 0; k < 2; k++) {
    await touchDrag(pcdp, [195, 650], [195, 450], 5, 16);
    await sleep(30);
    targets.push((await pstate()).target);
    await sleep(120);
  }
  await sleep(1200);
  ps = await pstate();
  glog(
    `(4) 1 枚目から速く 2 回はじく（200px、80ms）：止まる先 ${targets.join(' → ')}、最後 progress=${ps.progress}`,
  );
  check(
    targets.join() === '1,1' && ps.progress === 1,
    '1 回目で 2 枚目へ。2 回目は 3 枚目の鍵で進まず戻る（/lab/pager の既定の鍵）',
    glog,
  );
  const ptypes = await pp.evaluate(() => (window as unknown as { __ptypes: string[] }).__ptypes);
  const kinds = [...new Set(ptypes)];
  glog(`受け取った pointerdown: ${kinds.join(', ')}（${ptypes.length} 回）`);
  check(
    kinds.every((k) => k.startsWith('touch:')),
    'すべてタッチとして届いている',
    glog,
  );

  // 案の見本画面（いまは仮の画面。めくりはまだ無い）でも、ドラッグが canvas に届くか
  await pp.evaluate(() => {
    (window as unknown as { __ptypes: string[] }).__ptypes = [];
    location.hash = 'a-day';
  });
  await ready(pp);
  await touchDrag(pcdp, [195, 600], [195, 360], 8, 20);
  await sleep(300);
  const ptA = await pp.evaluate(() => (window as unknown as { __ptypes: string[] }).__ptypes);
  glog(`(5) #a-day（案 A の見本画面）で上へ 240px：pointerdown ${ptA.join(', ')}`);
  check(
    ptA.length === 1 && ptA[0] === 'touch:canvas',
    '案の見本画面でも、縦のドラッグは canvas へ届く',
    glog,
  );
  csp2.push(...(await cspOf(pp)));
  await pp.close();
  log('5. 触る面の中での本物のタッチのドラッグ → gesture.txt');
  log(
    `  ${glines.filter((l) => l.includes('=>')).length} 項目、NG ${glines.filter((l) => l.includes('=> NG')).length}`,
  );
  log('');

  // ---- 6. sandbox 付きの iframe の中（アーティファクトに近い枠）
  log('6. sandbox 付きの iframe の中（参考）');
  for (const sb of ['allow-scripts+allow-same-origin', 'allow-scripts']) {
    const fp = await ctx.newPage();
    observe(fp);
    await fp.goto(`${ORIGIN}/frame/${sb}.html?hash=b-day`, { waitUntil: 'load' });
    const frame = fp.frameLocator('#f');
    let ok = false;
    let note = '';
    try {
      await frame.locator('.touch canvas').waitFor({ timeout: 15_000 });
      await sleep(500);
      await frame.locator('.touch-bar button:text-is("閉じる")').tap();
      await frame.locator('.page .strip').first().waitFor({ timeout: 5000 });
      ok = true;
    } catch (e) {
      note = String(e).split('\n')[0] ?? '';
    }
    check(
      ok,
      `sandbox="${sb.split('+').join(' ')}"：#b-day で開き、閉じて見比べる面へ戻る ${note}`,
    );
    await fp.close();
  }
  log('');

  // 見比べる面の画像は、最後に別のタブで撮る（ヘッドレスでは、途中で撮ると、そのあとのタッチの送りで
  // snap が効かなくなることがあった。実機の動きとは関係のない、撮影の道具の癖）
  if (values.shots) {
    const sp = await ctx.newPage();
    observe(sp);
    await sp.goto(BASE, { waitUntil: 'load' });
    await sp.waitForSelector('.page');
    await sp.evaluate(() => document.fonts.ready);
    await sp.waitForFunction(() =>
      [...document.images]
        .filter((i) => i.getBoundingClientRect().top < window.innerHeight)
        .every((i) => i.complete),
    );
    await sleep(500);
    await sp.screenshot({ path: join(out, 'compare.png') });
    await sp.close();
  }

  // ---- 7. まとめ
  log('7. 通信とエラー（このページで開いたすべてのタブ）');
  const cspAll = [...csp1, ...csp2];
  check(
    watch.external.length === 0,
    `外部への通信 ${watch.external.length} 件（要求の総数 ${watch.requests}）`,
  );
  for (const u of watch.external.slice(0, 10)) log(`    ${u}`);
  check(watch.errors.length === 0, `コンソールのエラーと pageerror ${watch.errors.length} 件`);
  for (const u of watch.errors.slice(0, 10)) log(`    ${u}`);
  check(watch.failed.length === 0, `読み込みの失敗 ${watch.failed.length} 件`);
  for (const u of watch.failed.slice(0, 10)) log(`    ${u}`);
  check(cspAll.length === 0, `CSP の違反 ${cspAll.length} 件`);
  for (const u of cspAll.slice(0, 10)) log(`    ${u}`);
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}

log('');
log(failures === 0 ? '結果：すべて OK' : `結果：NG が ${failures} 件`);
log('');
const text = `${lines.join('\n')}\n`;
if (values.append) appendFileSync(join(out, 'checks.txt'), `\n${text}`);
else writeFileSync(join(out, 'checks.txt'), text);
if (values.shots) writeFileSync(join(out, 'gesture.txt'), `${glines.join('\n')}\n`);
if (!media()) writeFileSync(join(out, 'files.txt'), `${summarize(manifest)}\n`);
process.exit(failures === 0 ? 0 : 1);

function media() {
  return process.env['GATE_MEDIA_ROOT'];
}
