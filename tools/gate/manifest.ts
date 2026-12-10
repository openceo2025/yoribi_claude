// 公開用の一覧（apps/web/dist-gate.files.json）を作る。
//
// アーティファクトの上限：1 回の公開で 256 ファイル、1 ファイル 32MB、合計 64MB。
// 越えるときは、公開を何回かに分ける組（batches）を作る。1 回目に index.html を入れる。
// 順番は index.html → フォント以外（スクリプト、スタイル、画像、動画）→ フォント。
// 途中までしか公開されていなくても、ページは動く（足りないフォントは代わりの字で出る）。

export const LIMITS = {
  filesPerPublish: 256,
  bytesPerFile: 32 * 1024 * 1024,
  bytesPerPublish: 64 * 1024 * 1024,
} as const;

export interface FileEntry {
  /** 配信するパス（index.html からの相対） */
  as: string;
  /** リポジトリからの相対パス */
  path: string;
  bytes: number;
}

export interface Batch {
  count: number;
  bytes: number;
  files: FileEntry[];
}

export interface GateManifest {
  root: string;
  count: number;
  bytes: number;
  largest: FileEntry | null;
  limits: typeof LIMITS;
  /** 公開の回数（batches の数） */
  publishes: number;
  /** 上限を越えて、どう分けても公開できないファイル */
  tooLarge: FileEntry[];
  batches: Batch[];
}

const isFont = (p: string) => /\.(woff2?|ttf|otf)$/i.test(p);

function rank(f: FileEntry): number {
  if (f.as === 'index.html') return 0;
  return isFont(f.as) ? 2 : 1;
}

/** ファイルの一覧を、上限に収まる組に分ける。 */
export function packBatches(files: FileEntry[], limits = LIMITS): GateManifest['batches'] {
  const ordered = [...files].sort((a, b) => rank(a) - rank(b) || a.as.localeCompare(b.as));
  const batches: Batch[] = [];
  let cur: Batch = { count: 0, bytes: 0, files: [] };
  for (const f of ordered) {
    if (f.bytes > limits.bytesPerFile) continue;
    if (
      cur.count + 1 > limits.filesPerPublish ||
      (cur.count > 0 && cur.bytes + f.bytes > limits.bytesPerPublish)
    ) {
      batches.push(cur);
      cur = { count: 0, bytes: 0, files: [] };
    }
    cur.files.push(f);
    cur.count++;
    cur.bytes += f.bytes;
  }
  if (cur.count > 0) batches.push(cur);
  return batches;
}

export function buildManifest(root: string, files: FileEntry[], limits = LIMITS): GateManifest {
  const bytes = files.reduce((s, f) => s + f.bytes, 0);
  const largest = files.reduce<FileEntry | null>(
    (m, f) => (m === null || f.bytes > m.bytes ? f : m),
    null,
  );
  const batches = packBatches(files, limits);
  return {
    root,
    count: files.length,
    bytes,
    largest,
    limits,
    publishes: batches.length,
    tooLarge: files.filter((f) => f.bytes > limits.bytesPerFile),
    batches,
  };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

/** 人が読む要約（files.txt とビルドの出力）。 */
export function summarize(m: GateManifest): string {
  const lines = [
    `出力: ${m.root}/`,
    `ファイルの数: ${m.count}`,
    `合計の大きさ: ${formatBytes(m.bytes)}（${m.bytes} バイト）`,
    `いちばん大きいファイル: ${m.largest ? `${m.largest.as}（${formatBytes(m.largest.bytes)}）` : 'なし'}`,
    `上限: 1 回 ${m.limits.filesPerPublish} ファイル、1 ファイル ${formatBytes(m.limits.bytesPerFile)}、1 回 ${formatBytes(m.limits.bytesPerPublish)}`,
    `公開の回数: ${m.publishes}`,
  ];
  m.batches.forEach((b, i) => {
    const fonts = b.files.filter((f) => isFont(f.as)).length;
    lines.push(
      `  ${i + 1} 回目: ${b.count} ファイル、${formatBytes(b.bytes)}（うちフォント ${fonts}）${i === 0 ? '　index.html を含む' : ''}`,
    );
  });
  if (m.tooLarge.length) {
    lines.push(`上限を越えるファイル（公開できない）: ${m.tooLarge.map((f) => f.as).join(', ')}`);
  }
  return lines.join('\n');
}
