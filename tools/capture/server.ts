// dev サーバの起動と停止（capture と gesture で共有）。

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const VITE_BIN = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const WEB_DIR = join(ROOT, 'apps', 'web');

function fail(message: string): never {
  console.error(`capture: ${message}`);
  process.exit(2);
}

export type ServerState = 'yoribi' | 'other' | 'down';

/** そのポートで YORIBI の dev サーバが動いているか。別のアプリなら 'other'。 */
export async function probe(port: number): Promise<ServerState> {
  try {
    const res = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(1000) });
    const html = await res.text();
    return res.ok && html.includes('<title>YORIBI</title>') ? 'yoribi' : 'other';
  } catch {
    return 'down';
  }
}

export async function startServer(port: number): Promise<ChildProcess> {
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

export function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

/** ポートで YORIBI が動いていなければ起動する。起動したら、その子プロセスを返す（止めるのは呼んだ側）。 */
export async function ensureServer(port: number): Promise<ChildProcess | undefined> {
  const state = await probe(port);
  if (state === 'other') {
    fail(
      `ポート ${port} で YORIBI ではないサーバが動いている。--port か YORIBI_PORT で別のポートを使う`,
    );
  }
  if (state === 'down') {
    console.log(`dev サーバを起動する（${port}）`);
    return startServer(port);
  }
  return undefined;
}
