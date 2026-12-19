import { randomLook } from '@yoribi/art';
import { expect, it } from 'vitest';
import { island, transition } from './flow.ts';
import { Today, DAY1_BEAT_IDS } from '../../../../packages/art/src/day1/state.ts';

const seats = Array.from({ length: 6 }, (_, i) => ({
  id: String(i),
  name: '島' + i,
  look: randomLook(i, '仮'),
  privateRegion: '非公開',
  ...(i === 2 ? { publicRegion: '北海道' } : {}),
}));

it('仲間が満たした昼に夜から後置きし、再訪しても一席一枚で夜明けを待つ', () => {
  const today = new Today({ dawnAt: 1000 });
  const day = transition({ page: 'arrival' }, { type: 'arrive', seats, selfId: '4', today });
  for (const id of DAY1_BEAT_IDS) {
    const ids = id === 'B02' ? ['1'] : ['0', '1', '4'];
    for (const seatId of ids) today.post(id, { seatId, photo: Number(seatId) }, 10);
    expect(today.isEnough(id)).toBe(true);
  }
  today.endDay(20);
  const scroll = transition(transition(day, { type: 'night' }), { type: 'openToday' });
  if (scroll.page !== 'today') throw new Error('絵巻が開かない');
  const post = { seatId: scroll.cast.selfId, photo: 3, caption: '波のあと' };
  expect(scroll.today.postOf('B02', post.seatId)).toBeUndefined();
  scroll.today.post('B02', post, 30);
  const again = transition(transition(scroll, { type: 'backToFire' }), { type: 'openToday' });
  if (again.page !== 'today') throw new Error('絵巻が再び開かない');
  expect(again.today.postOf('B02', post.seatId)).toMatchObject(post);
  again.today.post('B02', post, 40);
  expect(today.count('B02')).toBe(2);
  expect(today.canOpenNextDay(999)).toBe(false);
  expect(today.canOpenNextDay(1000)).toBe(true);
});

it('六席が揃い、自分が一人だけのときに接続する', () => {
  expect(() => island(seats.slice(1), '1')).toThrow();
  expect(() => island([...seats.slice(1), ...seats.slice(1, 2)], '1')).toThrow();
  expect(() => island(seats, '7')).toThrow();
  const cast = island(seats, '3');
  expect(cast.seats.filter((s) => s.look.self).map((s) => s.id)).toEqual(['3']);
  expect(cast.seats[3]).not.toHaveProperty('publicRegion');
  expect(cast.seats[2]?.publicRegion).toBe('北海道');
  expect(JSON.stringify(cast)).not.toContain('非公開');
});

it('漂着から火へ進み、絵巻で昼と同じ投稿処理を使って戻る', () => {
  const photos: string[] = [];
  const today = { post: (photo: string) => photos.push(photo) };
  const day = transition({ page: 'arrival' }, { type: 'arrive', seats, selfId: '3', today });
  if (day.page !== 'day') throw new Error('昼に入れない');
  expect(transition(day, { type: 'openToday' })).toBe(day);
  const fire = transition(day, { type: 'night' });
  expect(fire.page).toBe('fire');
  const scroll = transition(fire, { type: 'openToday' });
  if (scroll.page !== 'today') throw new Error('絵巻が開かない');
  scroll.today.post('浜');
  const back = transition(scroll, { type: 'backToFire' });
  if (back.page !== 'fire') throw new Error('火に戻れない');
  expect(back.cast).toBe(day.cast);
  expect(back.today).toBe(today);
  expect(photos).toEqual(['浜']);
});

it('確定した姿だけを取り出し、元データの変更や非公開情報を持ち込まない', () => {
  const source = seats.map((s) => ({
    ...s,
    look: { ...s.look, self: true, privateRegion: '秘密', hair: { ...s.look.hair } },
  }));
  const cast = island(source, '0');
  if (!source[0] || !seats[0]) throw new Error('先頭の席がない');
  source[0].look.hair.color = '変更';
  expect(cast.seats[0]?.look).toEqual({ ...seats[0].look, name: '島0', self: true });
  expect(cast.seats.filter((s) => s.look.self)).toHaveLength(1);
});

it('絵巻の再訪と連打で席や今日の状態を初期化しない', () => {
  const arrival = { page: 'arrival' } as const;
  const enter = { type: 'arrive', seats, selfId: '1', today: {} } as const;
  expect(transition(arrival, { type: 'night' })).toBe(arrival);
  const day = transition(arrival, enter);
  const fire = transition(day, { type: 'night' });
  expect(transition(fire, enter)).toBe(fire);
  const today = transition(fire, { type: 'openToday' });
  expect(transition(today, { type: 'openToday' })).toBe(today);
  expect(transition(today, { type: 'night' })).toBe(today);
  const back = transition(today, { type: 'backToFire' });
  expect(transition(back, { type: 'backToFire' })).toBe(back);
  const again = transition(back, { type: 'openToday' });
  if (again.page !== 'today') throw new Error('再訪できない');
  expect(again.today).toBe(enter.today);
});
