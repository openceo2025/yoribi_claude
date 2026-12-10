// 関門 G1 の確認用ページ（apps/web/gate.html）のビルドのための Vite のプラグイン。
//
// - virtual:gate-media … review/WP-03A・B・C の素材と旧画面の画像の URL（無いものは null）。
//   素材は `?url` で読むので、ビルドの中で出力へ入る。PNG は縦横の大きさも渡す（読み込み前の場所取り）。
//   GATE_MEDIA_ROOT（リポジトリからの相対）を置くと、そこの review/ から取る（確認用の仮の素材）。
// - @fontsource の CSS から woff の予備を外す（woff2 だけを出す）。
// - ビルドの終わりに gate.html を index.html に名前を変え、公開用の一覧
//   apps/web/dist-gate.files.json を書く。

import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { buildManifest, summarize, type FileEntry } from './manifest.ts';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export const PLANS = ['a', 'b', 'c'] as const;
export const MEDIA_FILES = [
  'cast.png',
  'day1.png',
  'day1-after.png',
  'day2.png',
  'night.png',
  'night-wide.png',
  'flick.mp4',
  'place.mp4',
  'night.mp4',
] as const;
const OVERVIEW = 'docs/diagnosis/00-overview.png';

const VIRTUAL = 'virtual:gate-media';
const RESOLVED = `\0${VIRTUAL}`;

const posix = (p: string) => p.split('\\').join('/');
export const fromRoot = (p: string) => posix(relative(ROOT, p));

/** PNG の縦横（IHDR）。読めなければ null。 */
export function pngSize(file: string): { w: number; h: number } | null {
  try {
    const b = readFileSync(file);
    if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  } catch {
    return null;
  }
}

export function mediaRoot(): string {
  const r = process.env['GATE_MEDIA_ROOT'];
  return r ? resolve(ROOT, r) : ROOT;
}

function present(file: string): boolean {
  try {
    return statSync(file).isFile() && statSync(file).size > 0;
  } catch {
    return false;
  }
}

/** virtual:gate-media の中身。 */
export function mediaModule(root = mediaRoot()): { code: string; dirs: string[] } {
  const imports: string[] = [];
  const dirs: string[] = [];
  let n = 0;
  const entry = (file: string) => {
    if (!present(file)) return 'null';
    const id = `m${n++}`;
    imports.push(`import ${id} from ${JSON.stringify(`${posix(file)}?url`)};`);
    const size = file.endsWith('.png') ? pngSize(file) : null;
    return `{ url: ${id}, w: ${size?.w ?? 0}, h: ${size?.h ?? 0} }`;
  };
  const plans = PLANS.map((p) => {
    const dir = join(root, 'review', `WP-03${p.toUpperCase()}`);
    dirs.push(dir);
    const files = MEDIA_FILES.map((f) => `    ${JSON.stringify(f)}: ${entry(join(dir, f))},`);
    return `  ${p}: {\n${files.join('\n')}\n  },`;
  });
  const overview = entry(join(ROOT, OVERVIEW));
  const code = [
    ...imports,
    `export const media = {\n${plans.join('\n')}\n};`,
    `export const overview = ${overview};`,
    `export const mock = ${JSON.stringify(root !== ROOT)};`,
    '',
  ].join('\n');
  return { code, dirs };
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}

export function gatePlugin(): Plugin {
  let outDir = '';
  let isBuild = false;
  return {
    name: 'yoribi-gate',
    enforce: 'pre',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
      isBuild = c.command === 'build';
    },
    resolveId(id) {
      return id === VIRTUAL ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const { code, dirs } = mediaModule();
      for (const d of dirs) if (existsSync(d)) this.addWatchFile(d);
      return code;
    },
    transform(code, id) {
      // @fontsource の CSS：woff の予備を外す（woff2 だけを残す）
      if (!/[\\/]@fontsource[\\/][^?]+\.css(\?.*)?$/.test(id)) return null;
      return {
        code: code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, ''),
        map: null,
      };
    },
    closeBundle() {
      if (!isBuild) return;
      const from = join(outDir, 'gate.html');
      const to = join(outDir, 'index.html');
      if (existsSync(from)) renameSync(from, to);
      const files: FileEntry[] = walk(outDir)
        .map((f) => ({
          as: posix(relative(outDir, f)),
          path: fromRoot(f),
          bytes: statSync(f).size,
        }))
        .sort((a, b) => a.as.localeCompare(b.as));
      const woff = files.filter((f) => f.as.endsWith('.woff'));
      if (woff.length) throw new Error(`woff が出力に残っている: ${woff[0]?.as}`);
      const manifest = buildManifest(fromRoot(outDir), files);
      writeFileSync(`${outDir}.files.json`, `${JSON.stringify(manifest, null, 2)}\n`);
      console.log(`\n${summarize(manifest)}\n一覧: ${fromRoot(outDir)}.files.json`);
    },
  };
}
