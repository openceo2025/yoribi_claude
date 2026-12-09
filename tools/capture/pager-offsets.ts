// めくりの途中の、層ごとの縦位置の表（WP-02 の証拠 flick-offsets.txt を作る）。
//
//   node tools/capture/pager-offsets.ts --out review/WP-02 [--port 5180]
//
// /lab/pager を 390×844 で開き、window.__pager.layout(0, f)（1 枚目 → 2 枚目、f = 0 / 0.25 / 0.5 / 0.75 / 1）
// を読む。layout は Pager.transitionLayout の結果で、描くときと同じ計算。
// あわせて ?progress=f で開いた画面の、実際の層の y も読んで一致を確かめる。

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Page } from 'playwright';
import { ensureServer, ROOT, stopServer } from './server.ts';

interface Row {
  name: string;
  page: number | null;
  role: string;
  depth: number;
  offsetY: number;
  restTop: number;
  restBottom: number;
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

const FS = [0, 0.25, 0.5, 0.75, 1];
const lines: string[] = [];
const log = (s = '') => lines.push(s);
let ng = 0;

async function open(page: Page, q: string) {
  await page.goto(`http://localhost:${port}/lab/pager?${q}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset['ready'] === '1');
}

const server = await ensureServer(port);
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await open(page, 'progress=0&freeze=1');
  type P = { layout(a: number, f: number): Row[]; visible(): { y: number; height: number } };
  const vis = await page.evaluate(() => (window as unknown as { __pager: P }).__pager.visible());
  const table: Row[][] = [];
  for (const f of FS) {
    table.push(
      await page.evaluate((ff) => (window as unknown as { __pager: P }).__pager.layout(0, ff), f),
    );
  }

  const top = vis.y;
  const bottom = vis.y + vis.height;
  log('# WP-02 めくりの途中の、層ごとの縦位置（1 枚目 → 2 枚目）');
  log(
    `# 画面 390x844（DPR 2）。見えている設計空間の縦 = ${top.toFixed(1)} 〜 ${bottom.toFixed(1)}（高さ H = ${vis.height.toFixed(1)}）`,
  );
  log('# 値は層の縦のずれ（設計空間の単位。負は上へ）。残る層（persist）は 0 のまま。');
  log('# 出ていく層（out）は 0 → 上へ、入ってくる層（in）は下 → 0。');
  log(
    '# 中身の上端・下端は、ずらす前の層の中身の範囲。f=1 の「下端+ずれ」が見えている上端より上なら、画面の外。',
  );
  log('');
  const head = ['層', 'ページ', '役', 'depth', ...FS.map((f) => `f=${f.toFixed(2)}`), '移動量/H'];
  log(head.join('\t'));
  const rows0 = table[0] ?? [];
  for (let i = 0; i < rows0.length; i++) {
    const r = rows0[i] as Row;
    const ys = table.map((t) => (t[i] as Row).offsetY);
    const total = Math.abs((ys[ys.length - 1] ?? 0) - (ys[0] ?? 0));
    log(
      [
        r.name.padEnd(10),
        r.page === null ? '-' : String(r.page + 1),
        r.role,
        r.depth.toFixed(2),
        ...ys.map((y) => y.toFixed(1).padStart(8)),
        (total / vis.height).toFixed(3),
      ].join('\t'),
    );
  }
  log('');

  // 確かめること
  log('確かめたこと');
  const out1 = (table[FS.length - 1] ?? []).filter((r) => r.role === 'out');
  for (const r of out1) {
    const b = r.restBottom + r.offsetY;
    const ok = b < top;
    if (!ok) ng++;
    log(
      `  f=1 で ${r.name} の下端 ${b.toFixed(1)} ${ok ? '<' : '>='} 見えている上端 ${top.toFixed(1)} … ${ok ? '画面の外' : '残っている（NG）'}`,
    );
  }
  const in0 = (table[0] ?? []).filter((r) => r.role === 'in');
  for (const r of in0) {
    const t = r.restTop + r.offsetY;
    const ok = t > bottom;
    if (!ok) ng++;
    log(
      `  f=0 で ${r.name} の上端 ${t.toFixed(1)} ${ok ? '>' : '<='} 見えている下端 ${bottom.toFixed(1)} … ${ok ? '画面の外（下で待つ）' : 'NG'}`,
    );
  }
  for (const t of table) {
    for (const r of t.filter((x) => x.role === 'persist')) {
      if (r.offsetY !== 0) {
        ng++;
        log(`  NG: 残る層 ${r.name} が動いた ${r.offsetY}`);
      }
    }
  }
  log('  残る層（sky / sun / mountains / horizon）のずれは、すべての f で 0');
  for (const fi of [1, 2, 3]) {
    const outs = (table[fi] ?? [])
      .filter((r) => r.role === 'out')
      .sort((a, b) => a.depth - b.depth);
    const mags = outs.map((r) => Math.abs(r.offsetY));
    const inc = mags.every((m, i) => i === 0 || m > (mags[i - 1] ?? 0));
    if (!inc) ng++;
    log(
      `  f=${FS[fi]} の出ていく層の移動量（depth の小さい順）: ${mags.map((m) => m.toFixed(0)).join(' < ')} … ${inc ? '手前ほど大きい' : 'NG'}`,
    );
  }
  const out0 = (table[2] ?? []).filter((r) => r.role === 'out');
  const ratios = out0.map((r) => {
    const total = Math.abs(table[FS.length - 1]?.find((x) => x.name === r.name)?.offsetY ?? 0);
    return `${r.name} ${(Math.abs(r.offsetY) / total).toFixed(2)}`;
  });
  log(
    `  f=0.5 で各層が自分の移動量の何割まで進んだか: ${ratios.join('、')}（同じなら板。違うので、ばらけている）`,
  );
  log('');

  // 実際に ?progress=f で開いた画面の層の y と、表が一致するか
  log('?progress=f で開いた画面の、実際の層の y（表と同じか）');
  for (const f of [0.25, 0.5, 0.75]) {
    await open(page, `progress=${f}&freeze=1`);
    const planes = await page.evaluate(
      () =>
        (
          window as unknown as { __pager: { state(): { planes: { name: string; y: number }[] } } }
        ).__pager.state().planes,
    );
    const t = table[FS.indexOf(f)] ?? [];
    let maxd = 0;
    for (const p of planes) {
      const r = t.find((x) => x.name === p.name);
      if (r) maxd = Math.max(maxd, Math.abs(r.offsetY - p.y));
    }
    if (maxd > 0.01) ng++;
    log(`  progress=${f}: ${planes.length} 層、表との差の最大 ${maxd.toFixed(4)}`);
  }
  log('');
  log(ng === 0 ? '結果：すべて OK' : `結果：NG が ${ng} 件`);
  await ctx.close();
} finally {
  await browser.close();
  if (server) stopServer(server);
}

writeFileSync(join(out, 'flick-offsets.txt'), `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
process.exit(ng === 0 ? 0 : 1);
