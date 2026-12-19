// node review/WP-05/check-revisit.mjs
// 再訪（同じ Today で Day1Stage を作り直す）の確認。
// 前のマウントのステージ時計を想定した正の at を持つ Today を渡し、
//  - 再マウント 0.5 秒後に B02 の仲間の写真が置き終わった状態で見える
//  - 390×844 の (278,345) をタップして後置きでき、2 枚目が overflow[0] に出る
//  - もう一度アンマウント→再マウントしても 2 枚とも即座に収まって見える
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const fixture = `
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Day1Stage } from './lab/day1.tsx';
import { CAST } from '@yoribi/art';
import { Today } from '../../../packages/art/src/day1/state.ts';
import './base.css';

const seats = CAST.map((look, i) => ({ look, name: look.name, id: 'seat-' + i }));
const selfId = 'seat-2';

// 前のマウントのステージ時計で置いた想定の正の at を持つ Today。
// B01 は 3 人で充足（自身も投稿）、B02 は仲間 1 人で必要 1 を充足。
function makeRevisitToday() {
  const today = new Today({ day: 1, now: 0 });
  today.post('B01', { seatId: 'seat-0', photo: 0, caption: '朝いち' }, 3000);
  today.post('B01', { seatId: 'seat-1', photo: 1, caption: 'まぶしい' }, 5200);
  today.post('B01', { seatId: selfId, photo: 2, caption: 'まだ眠い' }, 7400);
  today.post('B02', { seatId: 'seat-1', photo: 3, caption: '手に握っていたもの' }, 9600);
  return today;
}

function App() {
  const [today] = useState(makeRevisitToday);
  const [mounted, setMounted] = useState(true);
  window.__revisit = {
    unmount: () => setMounted(false),
    mount: () => setMounted(true),
  };
  if (!mounted) return <div id="away">火の間</div>;
  return (
    <Day1Stage
      seats={seats}
      selfId={selfId}
      photos={[]}
      today={today}
      progress={1}
      sim={false}
    />
  );
}
createRoot(document.getElementById('root')).render(<App />);
`;

const PORT = 5187;
const lines = [];
const log = (...args) => {
  const line = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  lines.push(line);
  console.log(line);
};
const out = (name) => fileURLToPath(new URL(name, import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await createServer({
  optimizeDeps: { entries: ['index.html'], include: ['react-dom/client'] },
  root: fileURLToPath(new URL('../../apps/web/', import.meta.url)),
  server: { host: '127.0.0.1', port: PORT, strictPort: true, hmr: false },
  plugins: [
    {
      name: 'wp05-revisit-check',
      enforce: 'pre',
      load(id) {
        if (id.endsWith('/src/main.tsx')) return fixture;
      },
    },
  ],
});

let browser;
let failed = false;
try {
  await server.listen();
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      log('console error:', m.text());
    }
  });
  page.on('pageerror', (e) => {
    errors.push(e.message);
    log('pageerror:', e.message);
  });
  page.setDefaultTimeout(60000);

  const cdp = await context.newCDPSession(page);
  const tapCss = async (x, y) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1 }],
    });
    await sleep(30);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  const waitReady = async () => {
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.ready === '1' &&
        !!window.__day1 &&
        Math.abs(window.__day1.state().progress - 1) < 1e-6,
      null,
      { timeout: 60000 },
    );
  };
  const state = () => page.evaluate(() => window.__day1.state());
  const snap = () => page.evaluate(() => window.__day1.today());
  const b02Posts = async () =>
    (await snap()).beats[1].posts.map((p) => ({
      seatId: p.seatId,
      photo: p.photo,
      caption: p.caption,
      at: p.at,
    }));

  // 最初の読み込み＝前のマウントで置かれた状態の Today を渡して再マウントしたところ
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
  await waitReady();
  await sleep(500);
  await page.screenshot({ path: out('revisit-settled.png') });
  log('1) 再マウント 0.5 秒後 state', await state());
  log('1) B02 posts', await b02Posts());
  log('1) B02 satisfiedAt', (await snap()).beats[1].satisfiedAt);

  // 390×844 の (278,345)＝B02 の大きな枠の中心をタップ（後置き）
  await tapCss(278, 345);
  await sleep(350);
  const opened = (await state()).ui.open;
  log('2) (278,345) タップ後 ui.open', opened, 'input', await page.locator('input[type=text]').count());
  await page.screenshot({ path: out('revisit-tap.png') });
  assert.equal(opened, true, 'B02 の枠をタップしても写真選択が開かない');

  // 写真を選び、添え文を入れて置く
  const input = page.locator('input[type=text]');
  await input.fill('手のひらの鍵');
  log('2) 添え文入力後 ui', (await state()).ui);
  // 選択肢 0（設計空間 270,740）→ 390×844 の CSS 座標へ
  const scale = 390 / 1080;
  const offY = (844 - 1920 * scale) / 2;
  await tapCss(270 * scale, 740 * scale + offY);
  await sleep(200);
  // 「ここに置く」（設計空間 710,1360）
  await tapCss(710 * scale, 1360 * scale + offY);
  await sleep(2600);
  const afterPlace = await b02Posts();
  log('3) 置いた後 B02 posts', afterPlace);
  log('3) 置いた後 state', await state());
  await page.screenshot({ path: out('revisit-placed.png') });
  assert.equal(afterPlace.length, 2, '後置きで B02 が 2 枚にならない');
  assert.equal(afterPlace[1].seatId, 'seat-2', '2 枚目が本人の席でない');
  assert.equal(afterPlace[1].caption, '手のひらの鍵');
  assert.equal((await state()).ui.open, false);

  // アンマウント→同じ Today で再マウント
  await page.evaluate(() => window.__revisit.unmount());
  await page.locator('#away').waitFor();
  await page.evaluate(() => {
    document.documentElement.dataset.ready = '0';
    delete window.__day1;
    window.__revisit.mount();
  });
  await waitReady();
  await sleep(500);
  await page.screenshot({ path: out('revisit-remount.png') });
  const afterRemount = await b02Posts();
  log('4) 再アンマウント→再マウント 0.5 秒後 state', await state());
  log('4) 再アンマウント→再マウント後 B02 posts', afterRemount);
  assert.equal(afterRemount.length, 2, '再マウント後に B02 が 2 枚見えない');
  log('errors', errors);
  assert.deepEqual(errors, []);
  log('PASS check-revisit (WP-05)');
} catch (e) {
  failed = true;
  log('FAIL', e?.message ?? String(e));
  throw e;
} finally {
  try {
    writeFileSync(out('revisit.txt'), `${lines.join('\n')}\n`, 'utf8');
  } catch {
    /* ログ書き込みの失敗で結果を隠さない */
  }
  await browser?.close();
  await server.close();
  if (failed) process.exitCode = 1;
}
