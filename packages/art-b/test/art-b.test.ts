import { BEATS } from '@yoribi/scenario';
import { describe, expect, it } from 'vitest';
import { CAST } from '../src/cast.ts';
import { countParts, figureDef } from '../src/figure.ts';
import { PAPER } from '../src/palette.ts';
import { TEXT, unbroken } from '../src/text.ts';

const beat = (id: string) => {
  const b = BEATS.find((x) => x.id === id);
  if (!b) throw new Error(id);
  return b;
};

describe('六人', () => {
  it('六人いて、名前が重ならない', () => {
    expect(CAST).toHaveLength(6);
    expect(new Set(CAST.map((m) => m.name)).size).toBe(6);
  });

  it.each(CAST.map((m) => [m.name, m] as const))('%s は 10 部品以内', (_name, m) => {
    expect(countParts(figureDef(m.look, m.seed))).toBeLessThanOrEqual(10);
  });

  it('自分のキャラはひとりだけ', () => {
    expect(CAST.filter((m) => m.self)).toHaveLength(1);
  });
});

describe('文字は元の文から変えない', () => {
  it.each([
    ['B07', TEXT.b07],
    ['B08', TEXT.b08],
  ] as const)('%s の語りと要求は、改行を除くと元の文と一致', (id, t) => {
    const b = beat(id);
    expect(unbroken(t.narration)).toBe(b.narration);
    expect(unbroken(t.request)).toBe(b.request);
    expect(t.title).toBe(b.title);
  });

  it('B07 の要求は 3 人ぶん（綱の枠が 3 つ）', () => {
    expect(TEXT.b07.need).toBe(3);
  });
});

describe('色', () => {
  it('紙の色は 6〜8 色', () => {
    const n = Object.keys(PAPER).length;
    expect(n).toBeGreaterThanOrEqual(6);
    expect(n).toBeLessThanOrEqual(8);
  });
});
