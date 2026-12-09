/**
 * legacy/yoribi.html の `YB.BEATS = [ ... ];` を取り出し、型つきのビートに変換する。
 * 文言には手を加えない（examples を「・」で区切ることだけをする）。
 */

export interface ExtractedBeat {
  id: string;
  day: number;
  slot: number;
  title: string;
  narration: string;
  request: string;
  examples: string[];
  need: number;
}

type LegacyRow = [number, string, string, string, string, number];

const BLOCK = /YB\.BEATS\s*=\s*(\[[\s\S]*?\n\]);/;

function isLegacyRow(row: unknown): row is LegacyRow {
  return (
    Array.isArray(row) &&
    row.length === 6 &&
    typeof row[0] === 'number' &&
    typeof row[1] === 'string' &&
    typeof row[2] === 'string' &&
    typeof row[3] === 'string' &&
    typeof row[4] === 'string' &&
    typeof row[5] === 'number'
  );
}

export function extractBeats(html: string): ExtractedBeat[] {
  const match = BLOCK.exec(html.replace(/\r\n/g, '\n'));
  if (!match?.[1]) throw new Error('YB.BEATS が見つからない');

  const rows: unknown = JSON.parse(match[1]);
  if (!Array.isArray(rows)) throw new Error('YB.BEATS が配列ではない');

  const slotOfDay = new Map<number, number>();
  return rows.map((row: unknown, index): ExtractedBeat => {
    if (!isLegacyRow(row)) {
      throw new Error(`YB.BEATS[${index}] の形が想定と違う: ${JSON.stringify(row)}`);
    }
    const [day, title, narration, request, examples, need] = row;
    const slot = (slotOfDay.get(day) ?? 0) + 1;
    slotOfDay.set(day, slot);
    return {
      id: `B${String(index + 1).padStart(2, '0')}`,
      day,
      slot,
      title,
      narration,
      request,
      examples: examples === '' ? [] : examples.split('・'),
      need,
    };
  });
}

/** packages/scenario/src/beats.generated.ts の中身を作る。 */
export function renderModule(beats: readonly ExtractedBeat[]): string {
  const ids = beats.map((b) => `  | '${b.id}'`).join('\n');
  const body = beats
    .map((b) => {
      const fields = [
        `id: ${JSON.stringify(b.id)}`,
        `day: ${b.day}`,
        `slot: ${b.slot}`,
        `title: ${JSON.stringify(b.title)}`,
        `narration: ${JSON.stringify(b.narration)}`,
        `request: ${JSON.stringify(b.request)}`,
        `examples: ${JSON.stringify(b.examples)}`,
        `need: ${b.need}`,
      ];
      return `  { ${fields.join(', ')} },`;
    })
    .join('\n');

  return [
    '// このファイルは自動生成。手で編集しない。',
    '// 生成元: legacy/yoribi.html の YB.BEATS',
    '// 再生成: npm run extract-beats',
    '',
    "import type { Beat } from './types.ts';",
    '',
    'export type BeatId =',
    ids + ';',
    '',
    'export const BEATS: readonly Beat[] = [',
    body,
    '];',
    '',
  ].join('\n');
}
