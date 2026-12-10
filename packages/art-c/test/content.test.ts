import { describe, expect, it } from 'vitest';
import { BEATS } from '@yoribi/scenario';
import { CAST, partCount } from '../src/figure.ts';
import { beatText, NOTE_LINES, NOTES } from '../src/text.ts';

const flat = (s: string) => s.replace(/\n/g, '');

describe('six figures', () => {
  it('there are six', () => {
    expect(CAST).toHaveLength(6);
  });
  for (const look of CAST) {
    it(`${look.name} has at most 10 parts`, () => {
      expect(partCount(look)).toBeLessThanOrEqual(10);
    });
  }
});

describe('scenario text is shown as written', () => {
  for (const id of ['B07', 'B08'] as const) {
    const beat = BEATS.find((b) => b.id === id);
    it(`${id} narration and request match once line breaks are removed`, () => {
      expect(beat).toBeDefined();
      const t = beatText(id);
      expect(flat(t.narration)).toBe(beat?.narration);
      expect(flat(t.request)).toBe(beat?.request);
      expect(t.need).toBe(beat?.need);
    });
  }
  it('night notes keep their words', () => {
    for (const k of Object.keys(NOTES) as (keyof typeof NOTES)[]) {
      expect(flat(NOTE_LINES[k])).toBe(NOTES[k]);
    }
  });
});
