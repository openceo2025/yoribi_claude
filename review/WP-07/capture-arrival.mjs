// 漂着の通し動画（海→姿→名前→出身を隠す→浜→1日目 B01）を決定的に撮る。
// 15fps で window.__labRender(t) を呼び、React の切り替え（ArrivalStage→Day1Stage）を挟んで続ける。
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const OUT = resolve('review/WP-07');
const NAME = 'arrival-full';
const FPS = 15;
mkdirSync(OUT, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'yoribi-arrival-frames-'));
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5180/lab/arrival?demo=full&region=hide&sim=0', {
  waitUntil: 'load',
});
await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, {
  timeout: 60000,
});

let n = 0;
const shot = async (t) => {
  await page.evaluate((tt) => window.__labRender(tt), t);
  await page.screenshot({ path: join(dir, `f${String(n).padStart(5, '0')}.png`) });
  n++;
};
// 漂着：0 → 12.4 秒（12.5 秒で「1日目へ」）
for (let i = 0; i <= Math.round(12.4 * FPS); i++) {
  await shot((i * 1000) / FPS);
}
// 12.5 秒の「1日目へ」を起こしてから、1日目 B01 へ切り替わるのを待つ
await page.evaluate(() => window.__labRender(12500));
let handed = false;
for (let k = 0; k < 80; k++) {
  await page.waitForTimeout(250);
  handed = await page.evaluate(
    () => typeof window.__day1 !== 'undefined' && typeof window.__labRender === 'function',
  );
  if (handed) break;
}
console.log('handed to day1:', handed);
await page.waitForTimeout(500);
// B01 を 3 秒ぶん（読み込み・焼きをすましてから 0 秒から）
for (let i = 0; i <= Math.round(3.0 * FPS); i++) {
  await shot((i * 1000) / FPS);
}
console.log(`frames ${n}`);
if (errors.length) console.log('errors', JSON.stringify(errors));
await browser.close();

const mp4 = join(OUT, `${NAME}.mp4`);
const sheet = join(OUT, `${NAME}-contact.png`);
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(r.stderr);
};
ff([
  '-framerate',
  String(FPS),
  '-i',
  join(dir, 'f%05d.png'),
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '30',
  '-preset',
  'slow',
  '-vf',
  'scale=trunc(iw/2)*2:trunc(ih/2)*2',
  '-r',
  String(FPS),
  '-movflags',
  '+faststart',
  '-an',
  mp4,
]);
const seconds = Math.ceil(n / FPS);
ff([
  '-i',
  mp4,
  '-vf',
  `fps=1,scale=240:-2,tile=${seconds}x1:padding=4:color=white`,
  '-frames:v',
  '1',
  sheet,
]);
rmSync(dir, { recursive: true, force: true });
console.log('done', mp4, sheet, 'seconds', seconds);
