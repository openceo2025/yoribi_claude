import { describe, expect, it } from 'vitest';
import { CAST, SELF_INDEX } from '../src/cast.ts';
import { COUNTED_PARTS, figureDef } from '../src/figure.ts';

const counted = new Set<string>(COUNTED_PARTS);
// 数えないもの：差し替え（閉じた目・笑った目・後ろ髪）と、自分の台紙
const extra = /^(hairBack|eye[LR][ch]|[a-zA-Z]+Mount)$/;

describe('ちぎり絵の人形', () => {
  CAST.forEach((look, i) => {
    it(`${look.name} は数える部品が 10 個以内`, () => {
      const names = figureDef({ look, seed: 1 }).parts.map((p) => p.name);
      expect(names.filter((x) => counted.has(x)).length).toBeLessThanOrEqual(10);
      const others = names.filter((x) => !counted.has(x));
      for (const x of others) expect(x).toMatch(extra);
      // 台紙は自分（ふうた）だけ
      expect(others.some((x) => x.endsWith('Mount'))).toBe(i === SELF_INDEX);
    });
  });
});
