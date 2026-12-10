// dist-gate/ を、深い階層の下で配信する確認用のサーバ（Node の標準の機能だけ）。
//
//   node tools/gate/serve.ts [--port 5185] [--prefix /x/y/z/] [--no-csp]
//
// - 既定で厳しい Content-Security-Policy を付ける（自分自身と data:・blob: だけ）。
//   アーティファクト（外部のホストから何も読めない）に近づけるため。
// - 動画のために Range の要求に答える（iOS の Safari は 206 が無いと再生しない）。
// - /frame/<sandbox>.html … dist-gate を sandbox 付きの iframe に入れた確認用のページ。

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DIST = join(ROOT, 'apps', 'web', 'dist-gate');

export const STRICT_CSP = [
  "default-src 'self' data: blob:",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'none'",
].join('; ');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export interface ServeOptions {
  port: number;
  prefix?: string;
  csp?: boolean;
  dir?: string;
}

function framePage(prefix: string, sandbox: string, hash: string): string {
  const attr = sandbox === 'none' ? '' : ` sandbox="${sandbox.split('+').join(' ')}"`;
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>frame</title>
<style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style>
<iframe id="f"${attr} src="${prefix}index.html${hash ? `#${hash}` : ''}"></iframe>`;
}

export function serveGate(o: ServeOptions): Promise<Server> {
  const prefix = o.prefix ?? '/x/y/z/';
  const dir = resolve(o.dir ?? DIST);
  const csp = o.csp ?? true;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (csp) headers['Content-Security-Policy'] = STRICT_CSP;

    // /frame/<sandbox>.html?hash=... （sandbox は allow-scripts+allow-same-origin のように + でつなぐ）
    const frame = /^\/frame\/([a-z+-]+)\.html$/.exec(url.pathname);
    if (frame) {
      // 枠のページそのものには CSP を付けない（中の iframe のページには付く）
      res.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': TYPES['.html'] as string });
      res.end(framePage(prefix, frame[1] ?? 'none', url.searchParams.get('hash') ?? ''));
      return;
    }
    if (!url.pathname.startsWith(prefix)) {
      res.writeHead(404, headers).end('not found');
      return;
    }
    let rel = decodeURIComponent(url.pathname.slice(prefix.length));
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, headers).end('not found');
      return;
    }
    const size = statSync(file).size;
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    // sandbox（allow-same-origin なし）の中からも読めるように（オリジンが null になる）
    headers['Access-Control-Allow-Origin'] = '*';
    headers['Accept-Ranges'] = 'bytes';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
      if (start > end || start >= size) {
        res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` }).end();
        return;
      }
      res.writeHead(206, {
        ...headers,
        'Content-Type': type,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${size}`,
      });
      createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': String(size) });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
  });
  return new Promise((ok, ng) => {
    server.once('error', ng);
    server.listen(o.port, '127.0.0.1', () => ok(server));
  });
}

// 直接起動したとき
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: '5185' },
      prefix: { type: 'string', default: '/x/y/z/' },
      'no-csp': { type: 'boolean', default: false },
    },
  });
  if (!existsSync(join(DIST, 'index.html'))) {
    console.error('apps/web/dist-gate/index.html が無い。先に npm run build:gate');
    process.exit(2);
  }
  const port = Number(values.port);
  const prefix = values.prefix ?? '/x/y/z/';
  await serveGate({ port, prefix, csp: !values['no-csp'] });
  console.log(`http://localhost:${port}${prefix}index.html`);
}
