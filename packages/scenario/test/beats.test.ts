import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractBeats, renderModule } from '../../../tools/extract-beats/extract-beats.ts';
import { BEATS } from '../src/index.ts';

const legacyPath = fileURLToPath(new URL('../../../legacy/yoribi.html', import.meta.url));
const generatedPath = fileURLToPath(new URL('../src/beats.generated.ts', import.meta.url));

describe('BEATS', () => {
  it('90 件ある', () => {
    expect(BEATS).toHaveLength(90);
  });

  it('1〜30 日のそれぞれにちょうど 3 件あり、slot は 1, 2, 3 の順', () => {
    for (let day = 1; day <= 30; day++) {
      const ofDay = BEATS.filter((b) => b.day === day);
      expect(
        ofDay.map((b) => b.slot),
        `day ${day}`,
      ).toEqual([1, 2, 3]);
    }
  });

  it('日は昇順に並ぶ', () => {
    const days = BEATS.map((b) => b.day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });

  it('need は 1〜3', () => {
    for (const b of BEATS) expect([1, 2, 3], b.id).toContain(b.need);
  });

  it('id は B01 から B90 の連番', () => {
    expect(BEATS.map((b) => b.id)).toEqual(
      Array.from({ length: 90 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`),
    );
  });

  it('見出し・語り・要求は空でない', () => {
    for (const b of BEATS) {
      expect(b.title, b.id).not.toBe('');
      expect(b.narration, b.id).not.toBe('');
      expect(b.request, b.id).not.toBe('');
    }
  });

  it('examples に空の要素がない', () => {
    for (const b of BEATS) for (const e of b.examples) expect(e, b.id).not.toBe('');
  });

  it('request に「火」「炎」「燃」を含まない', () => {
    const hits = BEATS.filter((b) => /[火炎燃]/.test(b.request)).map((b) => `${b.id} ${b.request}`);
    expect(hits).toEqual([]);
  });

  it('legacy/yoribi.html から再抽出した結果と一字も違わない', () => {
    const fresh = extractBeats(readFileSync(legacyPath, 'utf8'));
    expect(fresh).toEqual(BEATS);
  });

  it('各ビートを legacy の行の形に戻すと、legacy にその行がそのままある', () => {
    const lines = new Set(readFileSync(legacyPath, 'utf8').split(/\r?\n/));
    for (const b of BEATS) {
      const row = JSON.stringify([
        b.day,
        b.title,
        b.narration,
        b.request,
        b.examples.join('・'),
        b.need,
      ]);
      expect(lines.has(row) || lines.has(`${row},`), b.id).toBe(true);
    }
  });

  it('beats.generated.ts が最新の抽出結果と一致する', () => {
    const fresh = renderModule(extractBeats(readFileSync(legacyPath, 'utf8')));
    expect(readFileSync(generatedPath, 'utf8')).toBe(fresh);
  });
});

describe('extractBeats', () => {
  it('examples は「・」で区切り、空文字なら空配列', () => {
    const html = ['YB.BEATS = [', '[1,"a","b","c","x・y",3],', '[1,"d","e","f","",1]', '];'].join(
      '\n',
    );
    const beats = extractBeats(html);
    expect(beats[0]?.examples).toEqual(['x', 'y']);
    expect(beats[1]?.examples).toEqual([]);
    expect(beats[1]?.slot).toBe(2);
  });

  it('CRLF の入力でも同じ結果になる', () => {
    const html = 'YB.BEATS = [\r\n[1,"a","b","c","",1]\r\n];\r\n';
    expect(extractBeats(html)).toHaveLength(1);
  });

  it('形の違う行があれば止まる', () => {
    expect(() => extractBeats('YB.BEATS = [\n[1,"a","b","c",2]\n];')).toThrow();
  });
});
