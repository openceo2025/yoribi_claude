import { describe, expect, it } from 'vitest';
import { BONES, COUNTED_PARTS, figureDef, itemParts } from '../src/figure.ts';
import { CAST, ITEM_KINDS, randomLook, SELF_INDEX } from '../src/looks.ts';

const counted = new Set<string>(COUNTED_PARTS);
// 数えないもの：差し替え（閉じた目・笑った目・後ろ髪）と、自分の台紙
const extra = /^(hairBack|eye[LR][ch]|[a-zA-Z]+Mount)$/;

describe('ちぎり絵の人形（キット v1）', () => {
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

  it('seed から作ったどの姿も、部品 10 個以内で、部品は骨に付く', () => {
    const bones = new Set(BONES.map((b) => b.name));
    for (let seed = 0; seed < 300; seed++) {
      const def = figureDef({ look: randomLook(seed, 'x'), seed });
      expect(def.parts.filter((p) => counted.has(p.name)).length).toBeLessThanOrEqual(10);
      for (const p of def.parts) expect(bones.has(p.bone)).toBe(true);
    }
  });

  it('持ち物はどれも作れ、付ける場所（ソケット）がある', () => {
    const look = CAST[0];
    if (!look) throw new Error('CAST が空');
    const sockets = new Set(figureDef({ look, seed: 1 }).sockets?.map((s) => s.name));
    for (const kind of ITEM_KINDS) {
      const parts = itemParts({ ...look, item: { kind, color: '#c8463c' } }, 3);
      if (kind === 'none') expect(parts).toHaveLength(0);
      else expect(parts.length).toBeGreaterThan(0);
      for (const p of parts) expect(sockets.has(p.socket)).toBe(true);
    }
  });
});
