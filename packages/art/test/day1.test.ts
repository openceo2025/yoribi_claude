import { BEATS } from '@yoribi/scenario';
import { describe, expect, it } from 'vitest';
import {
  DAY1_BEAT_IDS,
  DAY_MS,
  MAX_CAPTION,
  Today,
  captionLength,
  isValidCaption,
} from '../src/day1/state.ts';
import { Simulator } from '../src/day1/sim.ts';
import { DAY1_LABELS, day1BeatText } from '../src/day1/texts.ts';

describe('昼の一日：文言は物語の文のまま', () => {
  for (const id of DAY1_BEAT_IDS) {
    it(`${id} の語りと要求は、改行を除くと元の文と一致する`, () => {
      const b = BEATS.find((x) => x.id === id);
      expect(b).toBeDefined();
      const t = day1BeatText(id);
      expect(t.narration.replace(/\n/g, '')).toBe(b?.narration);
      expect(t.request.replace(/\n/g, '')).toBe(b?.request);
      expect(t.heading).toContain(b?.title ?? '-');
      expect(t.need).toBe(b?.need);
    });
  }
  it('最後の紙は「今日はここまで」', () => {
    expect(DAY1_LABELS.end).toBe('今日はここまで');
  });
});

describe('昼の一日：一日の規則', () => {
  it('B01 だけが開いていて、必要人数は 3・1・3', () => {
    const t = new Today({ dawnAt: 100000 });
    expect(t.isOpen('B01')).toBe(true);
    expect(t.isOpen('B02')).toBe(false);
    expect(t.isOpen('B03')).toBe(false);
    expect([t.need('B01'), t.need('B02'), t.need('B03')]).toEqual([3, 1, 3]);
    expect(() => t.post('B02', { seatId: 's1', photo: 0 }, 0)).toThrow();
    expect(() => t.post('B03', { seatId: 's1', photo: 0 }, 0)).toThrow();
  });

  it('ひとことは 40 字まで。41 字は拒む', () => {
    const t = new Today();
    expect(MAX_CAPTION).toBe(40);
    expect(captionLength('あ'.repeat(40))).toBe(40);
    expect(isValidCaption('あ'.repeat(40))).toBe(true);
    expect(isValidCaption('あ'.repeat(41))).toBe(false);
    expect(() => t.post('B01', { seatId: 's1', photo: 0, caption: 'あ'.repeat(41) }, 0)).toThrow();
    expect(t.count('B01')).toBe(0);
    t.post('B01', { seatId: 's1', photo: 0, caption: 'あ'.repeat(40) }, 0);
    expect(t.posts('B01')[0]?.caption).toHaveLength(40);
    // 添え文は任意（空でも置ける）
    t.post('B01', { seatId: 's2', photo: 1 }, 1);
    expect(t.posts('B01')[1]?.caption).toBe('');
  });

  it('不足の間は進めない。同じ席の置き直しは重複しない', () => {
    const t = new Today();
    expect(t.canAdvance(0)).toBe(false);
    expect(t.post('B01', { seatId: 's1', photo: 0, caption: '天井' }, 100).added).toBe(true);
    expect(t.isEnough('B01')).toBe(false);
    expect(t.remaining('B01')).toBe(2);
    expect(t.satisfiedAt('B01')).toBeNull();
    expect(t.canAdvance(0)).toBe(false);
    expect(t.isOpen('B02')).toBe(false);
    // 同じ席が置き直しても枚数は増えない
    const again = t.post('B01', { seatId: 's1', photo: 2, caption: '窓' }, 200);
    expect(again.added).toBe(false);
    expect(again.updated).toBe(true);
    expect(t.count('B01')).toBe(1);
    expect(t.posts('B01')[0]?.photo).toBe(2);
    expect(t.posts('B01')[0]?.caption).toBe('窓');
  });

  it('必要人数で足り、次のビートが開く。本人が未投稿でも仲間だけで足りる', () => {
    const t = new Today();
    t.post('B01', { seatId: 's0', photo: 0, caption: '天井' }, 1000);
    t.post('B01', { seatId: 's1', photo: 1, caption: '窓' }, 2000);
    const r = t.post('B01', { seatId: 's2', photo: 2, caption: '空' }, 3000);
    expect(r.satisfied).toBe(true);
    expect(t.isEnough('B01')).toBe(true);
    expect(t.satisfiedAt('B01')).toBe(3000);
    expect(t.canAdvance(0)).toBe(true);
    expect(t.isOpen('B02')).toBe(true);
    // B02 は 1 人で足りる。本人（self）が置かなくても仲間で満たせる
    t.post('B02', { seatId: 's3', photo: 3, caption: '鍵' }, 4000);
    expect(t.isEnough('B02')).toBe(true);
    expect(t.postOf('B02', 'self')).toBeUndefined();
    expect(t.isOpen('B03')).toBe(true);
    expect(t.canAdvance(1)).toBe(true);
    // 最後のページ（今日はここまで）は足りても先へ進めない
    t.post('B03', { seatId: 's1', photo: 1, caption: 'A' }, 5000);
    t.post('B03', { seatId: 's3', photo: 3, caption: 'B' }, 6000);
    t.post('B03', { seatId: 's0', photo: 0, caption: 'C' }, 7000);
    expect(t.canAdvance(2)).toBe(true);
    expect(t.canAdvance(3)).toBe(false);
  });

  it('開いた場面には後からでも置ける（足りたあとの後置き・再訪）', () => {
    const t = new Today();
    for (const s of ['s0', 's1', 's2']) t.post('B01', { seatId: s, photo: 0 }, 1000);
    expect(t.isOpen('B02')).toBe(true);
    // B02 が開いたあとで、B01 に 4 人目が置く
    const late = t.post('B01', { seatId: 's3', photo: 3, caption: '遅れて' }, 5000);
    expect(late.added).toBe(true);
    expect(late.satisfied).toBe(false); // もう足りているので「足りた瞬間」は再び来ない
    expect(t.count('B01')).toBe(4);
    expect(t.satisfiedAt('B01')).toBe(1000);
    // B02 を仲間が満たしたあと、本人が後から置く（再訪）
    t.post('B02', { seatId: 's1', photo: 1, caption: '鍵' }, 6000);
    expect(t.isEnough('B02')).toBe(true);
    const mine = t.post('B02', { seatId: 'self', photo: 4, caption: 'お守り' }, 7000);
    expect(mine.added).toBe(true);
    expect(t.count('B02')).toBe(2);
    expect(t.postOf('B02', 'self')?.caption).toBe('お守り');
    // 再訪でもう一度置き直しても重複しない
    t.post('B02', { seatId: 'self', photo: 5, caption: 'レシート' }, 8000);
    expect(t.count('B02')).toBe(2);
    expect(t.postOf('B02', 'self')?.photo).toBe(5);
  });

  it('状態を保存して戻しても、置いた時刻と添え文が残る（今日の絵巻を06へ渡す）', () => {
    const t = new Today({ day: 1, dawnAt: 50000, now: 0 });
    t.post('B01', { seatId: 's0', photo: 0, caption: '天井' }, -9000);
    t.post('B01', { seatId: 's1', photo: 1, caption: '窓' }, -7600);
    t.post('B01', { seatId: 's2', photo: 2, caption: '空' }, -6200);
    const snap = JSON.parse(JSON.stringify(t.snapshot())) as ReturnType<Today['snapshot']>;
    const back = Today.fromSnapshot(snap);
    expect(back.day).toBe(1);
    expect(back.isEnough('B01')).toBe(true);
    expect(back.isEnough('B02')).toBe(false);
    expect(back.isOpen('B02')).toBe(true);
    expect(back.satisfiedAt('B01')).toBe(-6200);
    expect(back.posts('B01').map((p) => [p.seatId, p.photo, p.caption, p.at])).toEqual([
      ['s0', 0, '天井', -9000],
      ['s1', 1, '窓', -7600],
      ['s2', 2, '空', -6200],
    ]);
    // 戻した側に同じ席が置いても重複しない
    back.post('B01', { seatId: 's2', photo: 5, caption: '画面' }, 100);
    expect(back.count('B01')).toBe(3);
    expect(back.postOf('B01', 's2')?.photo).toBe(5);
  });

  it('夜明け前は次の日を開かない。今日が終わっていても開かない', () => {
    const t = new Today({ day: 1, dawnAt: 10000, now: 0 });
    expect(t.canOpenNextDay(20000)).toBe(false); // まだ今日が終わっていない
    t.endDay(5000);
    expect(t.ended).toBe(true);
    expect(t.endedAt).toBe(5000);
    expect(t.canOpenNextDay(9999)).toBe(false);
    expect(() => t.openNextDay(9999)).toThrow();
    expect(t.canOpenNextDay(10000)).toBe(true);
    const next = t.openNextDay(10000);
    expect(next.day).toBe(2);
    expect(next.dawnAt).toBe(10000 + DAY_MS);
    expect(next.ended).toBe(false);
    expect(next.isOpen('B01')).toBe(true);
    expect(next.isOpen('B02')).toBe(false);
    expect(next.count('B01')).toBe(0);
    // 元の今日は変わらない
    expect(t.day).toBe(1);
  });
});

describe('六席シミュレータ（開発用・規則を曲げない）', () => {
  const seats = ['s0', 's1', 's2', 's3', 's4', 's5'].map((id, i) => ({ id, photo: i }));
  const selfId = 's2';

  it('仲間は本人の席には置かず、B01 は 2 枚で止めて本人に 1 枚残す', () => {
    const t = new Today();
    const sim = new Simulator({ selfId, seats, delayMs: 1000, gapMs: 1000 });
    sim.tick(0, t);
    expect(t.count('B01')).toBe(0);
    sim.tick(999, t);
    expect(t.count('B01')).toBe(0);
    sim.tick(1000, t);
    expect(t.count('B01')).toBe(1);
    sim.tick(2000, t);
    expect(t.count('B01')).toBe(2);
    sim.tick(50000, t);
    expect(t.count('B01')).toBe(2); // 3 枚目（本人の 1 枚）は残す
    expect(t.isEnough('B01')).toBe(false);
    expect(t.postOf('B01', selfId)).toBeUndefined();
    expect(t.posts('B01').every((p) => p.seatId !== selfId)).toBe(true);
    expect(t.canAdvance(0)).toBe(false);
    // 置かれた添え文は例から取り、40 字以内
    for (const p of t.posts('B01')) expect(isValidCaption(p.caption)).toBe(true);
  });

  it('本人が置けば足り、B02 は仲間が 1 枚置いて本人未投稿のまま満たせる', () => {
    const t = new Today();
    const sim = new Simulator({ selfId, seats, delayMs: 1000, gapMs: 1000 });
    sim.tick(1000, t);
    sim.tick(2000, t);
    expect(t.count('B01')).toBe(2);
    // 本人が 3 枚目を置く
    t.post('B01', { seatId: selfId, photo: 2, caption: '空' }, 3000);
    expect(t.isEnough('B01')).toBe(true);
    expect(t.isOpen('B02')).toBe(true);
    // B02 が開いた時刻 3000 から 1000ms 後に仲間が置く
    sim.tick(3999, t);
    expect(t.count('B02')).toBe(0);
    sim.tick(4000, t);
    expect(t.count('B02')).toBe(1);
    expect(t.isEnough('B02')).toBe(true);
    expect(t.postOf('B02', selfId)).toBeUndefined();
    expect(t.isOpen('B03')).toBe(true);
    // B03 も仲間は 2 枚まで。本人の 1 枚を残す
    sim.tick(4000 + 1000, t);
    sim.tick(4000 + 2000, t);
    sim.tick(100000, t);
    expect(t.count('B03')).toBe(2);
    expect(t.isEnough('B03')).toBe(false);
    expect(t.posts('B03').every((p) => p.seatId !== selfId)).toBe(true);
  });
});
