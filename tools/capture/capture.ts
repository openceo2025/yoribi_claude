// 画面を撮る。
//
//   npm run capture -- --route /lab/x --name foo --out review/WP-xx
//                      [--viewport mobile|desktop] [--wait ms] [--video 秒] [--query "t=1200&seed=7"]
//                      [--port 5180] [--ready] [--cpu-throttle 4]
//                      [--frames 30 --seconds 6 [--start ms]]
//
// - dev サーバが動いていなければ自分で起動し、終わったら止める。
//   ポートは --port か環境変数 YORIBI_PORT（既定 5180）。
// - --video を付けると webm を録って mp4 に変換し、コマの一覧画像（<name>-contact.png）も出す。
// - コンソールのエラー、pageerror、読み込みの失敗、外部への通信があれば、撮影が成功していても
//   終了コードを 1 にする。
// - --ready を付けると、ページが document.documentElement.dataset.ready = '1' にするまで待つ（最大 20 秒）。
// - --cpu-throttle で CPU を N 倍遅くする（Chrome DevTools Protocol の Emulation.setCPUThrottlingRate）。
// - ページが window.__captureReport に値を置いていれば、その JSON を出力する（計測値の受け渡し）。
// - ブラウザはキャッシュ済みのもの（Playwright 1.59.1 用）だけを使う。ダウンロードはしない。
// - --frames <fps> --seconds <秒> は決定的な書き出し：ページの window.__labRender(t) を
//   start（既定 0）から 1/fps 秒ずつ呼び、1 コマずつ撮って ffmpeg で <name>.mp4 にする
//   （コンタクトシート <name>-contact.png も）。実時間に依存しないので、コマは落ちない。
//   クエリに freeze=1 を足して開く。--viewport export（1080×1920、DPR 1）と組むと 9:16 の縦動画になる。
//   見本画面の側の約束は apps/web/src/labkit.ts（runLab が __labRender を置く）。
// - --record <秒> はブラウザの中の録画（canvas.captureStream + MediaRecorder）を試し、
//   録れたバイト数と形式を出力する（window.__labRecord）。

import type { ChildProcess } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type BrowserContextOptions } from 'playwright';
import { ensureServer, ROOT, stopServer } from './server.ts';

/** 出力にはリポジトリからの相対パスを出す（ログに PC 固有のパスを残さない）。 */
const show = (p: string) => relative(ROOT, p).split('\\').join('/');

const VIEWPORTS = {
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  desktop: {
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
  /** 書き出し用：安全域ちょうど（9:16）。1 CSS 画素 = 1 画素 */
  export: {
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
} satisfies Record<string, BrowserContextOptions>;

type ViewportName = keyof typeof VIEWPORTS;

function fail(message: string): never {
  console.error(`capture: ${message}`);
  process.exit(2);
}

function parse() {
  const { values } = parseArgs({
    options: {
      route: { type: 'string', default: '/' },
      name: { type: 'string' },
      out: { type: 'string' },
      viewport: { type: 'string', default: 'mobile' },
      wait: { type: 'string', default: '300' },
      video: { type: 'string' },
      query: { type: 'string' },
      port: { type: 'string', default: process.env['YORIBI_PORT'] ?? '5180' },
      ready: { type: 'boolean', default: false },
      'ready-timeout': { type: 'string', default: '20000' },
      'cpu-throttle': { type: 'string' },
      frames: { type: 'string' },
      seconds: { type: 'string' },
      start: { type: 'string', default: '0' },
      record: { type: 'string' },
    },
    strict: true,
  });

  if (!values.name) fail('--name が要る');
  if (!values.out) fail('--out が要る');
  if (!(values.viewport in VIEWPORTS))
    fail(`--viewport は mobile か desktop か export: ${values.viewport}`);
  const frames = values.frames === undefined ? 0 : Number(values.frames);
  const seconds = values.seconds === undefined ? 0 : Number(values.seconds);
  const startMs = Number(values.start);
  if (!Number.isFinite(frames) || frames < 0) fail(`--frames が不正: ${values.frames}`);
  if (frames > 0 && !(seconds > 0)) fail('--frames には --seconds が要る');
  if (!Number.isFinite(startMs)) fail(`--start が不正: ${values.start}`);
  const port = Number(values.port);
  const wait = Number(values.wait);
  const video = values.video === undefined ? 0 : Number(values.video);
  if (!Number.isInteger(port) || port <= 0) fail(`--port が不正: ${values.port}`);
  if (!Number.isFinite(wait) || wait < 0) fail(`--wait が不正: ${values.wait}`);
  if (!Number.isFinite(video) || video < 0) fail(`--video が不正: ${values.video}`);

  const throttle = values['cpu-throttle'] === undefined ? 1 : Number(values['cpu-throttle']);
  if (!Number.isFinite(throttle) || throttle < 1)
    fail(`--cpu-throttle が不正: ${values['cpu-throttle']}`);
  const route = normalizeRoute(values.route);
  const raw = (values.query ?? '').replace(/^\?/, '');
  const withFreeze =
    frames > 0 && !/(^|&)freeze=/.test(raw) ? [raw, 'freeze=1'].filter(Boolean).join('&') : raw;
  const query = withFreeze ? `?${withFreeze}` : '';

  return {
    name: values.name,
    out: resolve(ROOT, values.out),
    viewport: values.viewport as ViewportName,
    wait,
    video,
    frames,
    seconds,
    startMs,
    record: values.record === undefined ? 0 : Number(values.record),
    port,
    ready: values.ready,
    readyTimeout: Number(values['ready-timeout']) || 20000,
    throttle,
    url: `http://localhost:${port}${route}${query}`,
  };
}

/**
 * Git Bash（MSYS）は `/lab/x` のような引数を `C:/Program Files/Git/lab/x` に書き換えてしまう。
 * その形なら元に戻す。戻せない形なら止める。
 */
function normalizeRoute(raw: string): string {
  if (/^[A-Za-z]:[\\/]/.test(raw)) {
    const restored = /^[A-Za-z]:[\\/].*?[\\/]Git([\\/].*)$/i.exec(raw)?.[1]?.replace(/\\/g, '/');
    if (!restored) {
      fail(
        `--route がファイルのパスに変換されている: ${raw}（MSYS_NO_PATHCONV=1 を付けて実行する）`,
      );
    }
    console.warn(`--route を Git Bash の変換から戻した: ${raw} -> ${restored}`);
    return restored;
  }
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function ffmpeg(args: string[]) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    encoding: 'utf8',
  });
  if (r.error) throw new Error(`ffmpeg を起動できない: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg が失敗した: ${r.stderr}`);
}

/** webm を mp4 にし、1 秒おきのコマを横に並べたコンタクトシートを作る。 */
function convertVideo(webm: string, mp4: string, sheet: string, seconds: number) {
  ffmpeg([
    '-i',
    webm,
    '-t',
    String(seconds),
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
    '-movflags',
    '+faststart',
    '-an',
    mp4,
  ]);
  contactSheet(mp4, sheet, seconds);
}

/** 1 秒おきのコマ（0 秒、1 秒、2 秒…の瞬間）を横に並べる。 */
function contactSheet(mp4: string, sheet: string, seconds: number) {
  const frames = Math.max(1, Math.ceil(seconds));
  ffmpeg([
    '-i',
    mp4,
    '-vf',
    `select='isnan(prev_selected_t)+gte(t-prev_selected_t-0.001,1)',scale=240:-2,tile=${frames}x1:padding=4:color=white`,
    '-fps_mode',
    'passthrough',
    '-frames:v',
    '1',
    sheet,
  ]);
}

/** 連番の PNG を mp4（H.264、yuv420p）にする。 */
function encodeFrames(dir: string, fps: number, mp4: string, crf = 26) {
  ffmpeg([
    '-framerate',
    String(fps),
    '-i',
    join(dir, 'f%05d.png'),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(crf),
    '-preset',
    'slow',
    '-vf',
    'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-r',
    String(fps),
    '-movflags',
    '+faststart',
    '-an',
    mp4,
  ]);
}

async function main() {
  const opts = parse();
  mkdirSync(opts.out, { recursive: true });

  const problems: string[] = [];
  const server: ChildProcess | undefined = await ensureServer(opts.port);

  const videoDir = opts.video > 0 ? mkdtempSync(join(tmpdir(), 'yoribi-capture-')) : undefined;
  const preset = VIEWPORTS[opts.viewport];

  let browser;
  try {
    browser = await chromium.launch();
  } catch (e) {
    if (server) stopServer(server);
    fail(
      `ブラウザを起動できない（ダウンロードはしない。Playwright 1.59.1 用の Chromium がキャッシュにあるか確かめる）:\n${String(e)}`,
    );
  }

  try {
    const context = await browser.newContext({
      ...preset,
      ...(videoDir ? { recordVideo: { dir: videoDir, size: preset.viewport } } : {}),
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(`console.error: ${msg.text()}`);
      // 警告は失敗にしない。出力して見えるようにする（焼いた部分木の警告など）
      else if (msg.type() === 'warning') console.log(`console.warn: ${msg.text()}`);
    });
    page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
    page.on('requestfailed', (req) =>
      problems.push(`requestfailed: ${req.url()} (${req.failure()?.errorText ?? '?'})`),
    );
    page.on('request', (req) => {
      const { hostname, protocol } = new URL(req.url());
      const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
      if ((protocol === 'http:' || protocol === 'https:') && !local) {
        problems.push(`external request: ${req.url()}`);
      }
    });

    if (opts.throttle > 1) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.throttle });
      console.log(`cpu throttle x${opts.throttle}`);
    }

    const started = Date.now();
    const res = await page.goto(opts.url, { waitUntil: 'load' });
    if (!res?.ok()) problems.push(`HTTP ${res?.status() ?? '?'}: ${opts.url}`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    if (opts.ready) {
      await page.waitForFunction(() => document.documentElement.dataset['ready'] === '1', null, {
        timeout: opts.readyTimeout,
      });
    }
    await page.waitForTimeout(opts.wait);
    const report = await page.evaluate(
      () => (window as unknown as { __captureReport?: unknown }).__captureReport ?? null,
    );
    if (report !== null) console.log(`report ${opts.name}: ${JSON.stringify(report)}`);

    const metrics = await page.evaluate(() => {
      const se = document.scrollingElement ?? document.documentElement;
      const canvas = document.querySelector('canvas');
      const rect = canvas?.getBoundingClientRect();
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: se.scrollWidth,
        scrollHeight: se.scrollHeight,
        canvasCss: rect ? `${rect.width}x${rect.height}` : null,
        canvasPx: canvas ? `${canvas.width}x${canvas.height}` : null,
      };
    });
    console.log(`metrics ${opts.name}: ${JSON.stringify(metrics)}`);

    const png = join(opts.out, `${opts.name}.png`);
    await page.screenshot({ path: png });
    console.log(`png   ${show(png)}`);

    if (opts.record > 0) {
      const rec = await page.evaluate(
        (sec) =>
          (
            window as unknown as {
              __labRecord: (s: number) => Promise<{ bytes: number; type: string }>;
            }
          ).__labRecord(sec),
        opts.record,
      );
      console.log(`record ${opts.name}: ${JSON.stringify({ seconds: opts.record, ...rec })}`);
      if (!(rec.bytes > 0)) problems.push('ブラウザの中の録画が空だった');
    }

    if (opts.frames > 0) {
      const mp4 = join(opts.out, `${opts.name}.mp4`);
      const sheet = join(opts.out, `${opts.name}-contact.png`);
      const n = Math.round(opts.frames * opts.seconds);
      const dir = mkdtempSync(join(tmpdir(), 'yoribi-frames-'));
      try {
        const hasRender = await page.evaluate(
          () => typeof (window as unknown as { __labRender?: unknown }).__labRender === 'function',
        );
        if (!hasRender)
          throw new Error('ページに window.__labRender がない（labkit の runLab を使う）');
        const t0 = Date.now();
        for (let i = 0; i < n; i++) {
          const t = opts.startMs + (i * 1000) / opts.frames;
          await page.evaluate((tt) => {
            (window as unknown as { __labRender: (t: number) => void }).__labRender(tt);
          }, t);
          await page.screenshot({ path: join(dir, `f${String(i).padStart(5, '0')}.png`) });
        }
        console.log(`frames ${n} 枚を ${((Date.now() - t0) / 1000).toFixed(1)} 秒で撮った`);
        encodeFrames(dir, opts.frames, mp4);
        let mb = statSync(mp4).size / 1024 / 1024;
        for (const crf of [32, 36]) {
          if (mb <= 3) break;
          encodeFrames(dir, opts.frames, mp4, crf);
          mb = statSync(mp4).size / 1024 / 1024;
        }
        contactSheet(mp4, sheet, opts.seconds);
        console.log(`mp4   ${show(mp4)} (${mb.toFixed(2)} MB, ${opts.frames}fps, ${n} frames)`);
        console.log(`sheet ${show(sheet)}`);
        if (mb > 3) problems.push(`動画が 3MB を超えた: ${mb.toFixed(2)} MB`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    if (videoDir) {
      const remaining = opts.video * 1000 - (Date.now() - started);
      if (remaining > 0) await page.waitForTimeout(remaining);
    }
    await context.close();

    if (videoDir) {
      const webm = readdirSync(videoDir).find((f) => f.endsWith('.webm'));
      if (!webm) throw new Error('録画ファイルができなかった');
      const mp4 = join(opts.out, `${opts.name}.mp4`);
      const sheet = join(opts.out, `${opts.name}-contact.png`);
      convertVideo(join(videoDir, webm), mp4, sheet, opts.video);
      const mb = statSync(mp4).size / 1024 / 1024;
      console.log(`mp4   ${show(mp4)} (${mb.toFixed(2)} MB)`);
      console.log(`sheet ${show(sheet)}`);
      if (mb > 3) problems.push(`動画が 3MB を超えた: ${mb.toFixed(2)} MB`);
    }
  } finally {
    await browser.close();
    if (server) {
      stopServer(server);
      console.log('dev サーバを止めた');
    }
    if (videoDir && existsSync(videoDir)) rmSync(videoDir, { recursive: true, force: true });
  }

  if (problems.length > 0) {
    console.error(
      `capture: 問題が ${problems.length} 件\n${problems.map((p) => `  ${p}`).join('\n')}`,
    );
    process.exit(1);
  }
}

await main();
