import { BEATS } from '@yoribi/scenario';
import { describe, expect, it } from 'vitest';
import { beatText, NOTES } from '../src/text.ts';

describe('表示する文は物語の文のまま', () => {
  for (const id of ['B07', 'B08'] as const) {
    it(`${id} の語りと要求は、改行を除くと元の文と一致する`, () => {
      const b = BEATS.find((x) => x.id === id);
      expect(b).toBeDefined();
      const t = beatText(id);
      expect(t.narration.replace(/\n/g, '')).toBe(b?.narration);
      expect(t.request.replace(/\n/g, '')).toBe(b?.request);
      expect(t.heading).toContain(b?.title ?? '-');
    });
  }
  it('夜のひとことは指示書の文', () => {
    expect(NOTES.Amara).toBe('今日は市場でマンゴーを買った。');
    expect(NOTES.Noor).toBe('こっちは雨。屋根の音がいい。');
  });
});
