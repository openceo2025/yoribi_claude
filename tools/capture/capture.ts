// 画面を撮る。
//
//   npm run capture -- --route /lab/x --name foo --out review/WP-xx
//                      [--viewport mobile|desktop] [--wait ms] [--video 秒] [--query "t=1200&seed=7"]
//                      [--port 5180] [--ready] [--cpu-throttle 4]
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

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, type BrowserContextOptions } from 'playwright';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const VITE_BIN = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const WEB_DIR = join(ROOT, 'apps', 'web');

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
      'cpu-throttle': { type: 'string' },
    },
    strict: true,
  });

  if (!values.name) fail('--name が要る');
  if (!values.out) fail('--out が要る');
  if (!(values.viewport in VIEWPORTS)) fail(`--viewport は mobile か desktop: ${values.viewport}`);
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
  const query = values.query ? `?${values.query.replace(/^\?/, '')}` : '';

  return {
    name: values.name,
    out: resolve(ROOT, values.out),
    viewport: values.viewport as ViewportName,
    wait,
    video,
    port,
    ready: values.ready,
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

type ServerState = 'yoribi' | 'other' | 'down';

/** そのポートで YORIBI の dev サーバが動いているか。別のアプリなら 'other'。 */
async function probe(port: number): Promise<ServerState> {
  try {
    const res = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(1000) });
    const html = await res.text();
    return res.ok && html.includes('<title>YORIBI</title>') ? 'yoribi' : 'other';
  } catch {
    return 'down';
  }
}

async function startServer(port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [VITE_BIN, '--port', String(port), '--strictPort'], {
    cwd: WEB_DIR,
    env: { ...process.env, YORIBI_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout?.on('data', (d: Buffer) => (log += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (log += d.toString()));

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) fail(`dev サーバが起動しなかった:\n${log}`);
    if ((await probe(port)) === 'yoribi') return child;
    await new Promise((r) => setTimeout(r, 200));
  }
  stopServer(child);
  fail(`dev サーバが 30 秒で応答しなかった:\n${log}`);
}

function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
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
  const frames = Math.max(1, Math.ceil(seconds));
  ffmpeg([
    '-i',
    mp4,
    '-vf',
    `fps=1,scale=240:-2,tile=${frames}x1:padding=4:color=white`,
    '-frames:v',
    '1',
    sheet,
  ]);
}

async function main() {
  const opts = parse();
  mkdirSync(opts.out, { recursive: true });

  const problems: string[] = [];
  let server: ChildProcess | undefined;
  const state = await probe(opts.port);
  if (state === 'other') {
    fail(
      `ポート ${opts.port} で YORIBI ではないサーバが動いている。--port か YORIBI_PORT で別のポートを使う`,
    );
  }
  if (state === 'down') {
    console.log(`dev サーバを起動する（${opts.port}）`);
    server = await startServer(opts.port);
  }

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
        timeout: 20_000,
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
