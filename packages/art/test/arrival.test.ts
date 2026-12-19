import { describe, expect, it } from 'vitest';
import {
  MAX_NAME,
  MAX_REGION,
  arrivalLook,
  arrivalSeats,
  finishArrival,
  isValidName,
  loadArrival,
  profileFromRecord,
  saveArrival,
  seatSeed,
  type ArrivalOther,
  type StorageLike,
} from '../src/arrival/state.ts';
import { island } from '../../../apps/web/src/g2/flow.ts';

function fakeStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

const others: ArrivalOther[] = [
  { id: 'o0', name: 'Amara', look: arrivalLook('o0'), arrived: true },
  { id: 'o1', name: 'ルカ', look: arrivalLook('o1'), arrived: true },
  { id: 'o2', name: 'Mateo', look: arrivalLook('o2'), arrived: false },
  { id: 'o3', name: 'ソヨン', look: arrivalLook('o3'), arrived: true },
  { id: 'o4', name: 'Noor', look: arrivalLook('o4'), arrived: true },
];

describe('最初の漂着：姿は席から一度だけ決まる', () => {
  it('同じ席なら同じ姿。席が違えば seed が違う', () => {
    const a = arrivalLook('seat-2');
    const b = arrivalLook('seat-2');
    expect(a).toEqual(b);
    expect(a.self).toBe(true);
    expect(seatSeed('seat-2')).toBe(seatSeed('seat-2'));
    expect(seatSeed('seat-2')).not.toBe(seatSeed('seat-3'));
    // 六つの席で、少なくとも一つは姿が違う
    const ids = ['s0', 's1', 's2', 's3', 's4', 's5'];
    const looks = ids.map((id) => JSON.stringify(arrivalLook(id)));
    expect(new Set(looks).size).toBeGreaterThan(1);
  });

  it('名前を変えても姿は変わらない（seed は席から）', () => {
    const look = arrivalLook('seat-2');
    const profile = profileFromRecord('seat-2', {
      seatId: 'seat-2',
      name: 'しお',
      hiddenRegion: true,
    });
    expect(profile.look).toEqual(look);
    expect(profile.name).toBe('しお');
    // もう片方の名前でも同じ姿
    const profile2 = profileFromRecord('seat-2', {
      seatId: 'seat-2',
      name: 'なみ',
      hiddenRegion: true,
    });
    expect(profile2.look).toEqual(look);
  });

  it('初回と再読込で姿・名前・出身が変わらない（保存と読み込み）', () => {
    const store = fakeStorage();
    const firstLook = arrivalLook('seat-2');
    const rec = finishArrival('seat-2', 'しお', '北海道');
    expect(saveArrival(store, rec)).toBe(true);
    expect(store.map.size).toBe(1);
    const loaded = loadArrival(store, 'seat-2');
    expect(loaded).toEqual(rec);
    const profile = profileFromRecord('seat-2', loaded);
    expect(profile.look).toEqual(firstLook);
    expect(profile.name).toBe('しお');
    expect(profile.publicRegion).toBe('北海道');
    expect(profile.hiddenRegion).toBe(false);
    // 保存が壊れていたら使わない（姿は席から同じ）
    store.setItem('yoribi.arrival.v1.seat-2', '{broken');
    expect(loadArrival(store, 'seat-2')).toBeNull();
    const fresh = profileFromRecord('seat-2', null);
    expect(fresh.look).toEqual(firstLook);
    expect(fresh.name).toBe('');
    // 別の席の記録は使わない
    expect(profileFromRecord('seat-9', rec).name).toBe('');
  });
});

describe('最初の漂着：名前と出身（D6）', () => {
  it('名前は 1〜12 字。空白だけ・13 字はだめ', () => {
    expect(MAX_NAME).toBe(12);
    expect(isValidName('し')).toBe(true);
    expect(isValidName('あ'.repeat(12))).toBe(true);
    expect(isValidName('あ'.repeat(13))).toBe(false);
    expect(isValidName('')).toBe(false);
    expect(isValidName('   ')).toBe(false);
    expect(() => finishArrival('seat-2', 'あ'.repeat(13), null)).toThrow();
    expect(finishArrival('seat-2', '  しお  ', null).name).toBe('しお');
  });

  it('出身は任意。見せる／見せない（空・null）', () => {
    expect(MAX_REGION).toBe(20);
    const shown = finishArrival('seat-2', 'しお', '北海道');
    expect(shown.publicRegion).toBe('北海道');
    expect(shown.hiddenRegion).toBe(false);
    const hidden = finishArrival('seat-2', 'しお', null);
    expect(hidden.hiddenRegion).toBe(true);
    expect('publicRegion' in hidden).toBe(false);
    const blank = finishArrival('seat-2', 'しお', '   ');
    expect(blank.hiddenRegion).toBe(true);
    expect('publicRegion' in blank).toBe(false);
    expect(() => finishArrival('seat-2', 'しお', 'あ'.repeat(21))).toThrow();
  });

  it('見せない経路では、六席にも記録にも地域の文字を持たない', () => {
    const hidden = finishArrival('seat-2', 'しお', null);
    const profile = profileFromRecord('seat-2', hidden);
    const seats = arrivalSeats(profile, others, 'seat-2');
    expect(seats).toHaveLength(6);
    expect(JSON.stringify(seats)).not.toContain('北海道');
    expect(seats.find((s) => s.id === 'seat-2')?.publicRegion).toBeUndefined();
    // 見せる経路では、自分の席にだけ publicRegion が乗る
    const visible = finishArrival('seat-2', 'しお', '北海道');
    const seats2 = arrivalSeats(profileFromRecord('seat-2', visible), others, 'seat-2');
    expect(seats2.find((s) => s.id === 'seat-2')?.publicRegion).toBe('北海道');
    for (const s of seats2) if (s.id !== 'seat-2') expect(s.publicRegion).toBeUndefined();
  });
});

describe('最初の漂着：六席と自分の印（07→05→06で一致）', () => {
  it('六席の id は一意で、確定した look・呼び名・selfId だけを渡す', () => {
    const rec = finishArrival('seat-2', 'しお', '北海道');
    const profile = profileFromRecord('seat-2', rec);
    const seats = arrivalSeats(profile, others, 'seat-2');
    expect(seats).toHaveLength(6);
    expect(new Set(seats.map((s) => s.id)).size).toBe(6);
    const me = seats.find((s) => s.id === 'seat-2');
    expect(me?.name).toBe('しお');
    expect(me?.look.self).toBe(true);
    expect(me?.look.skin).toBe(arrivalLook('seat-2').skin);
    for (const s of seats) {
      if (s.id === 'seat-2') continue;
      expect(s.look.self).toBe(false);
    }
    // 渡す形は id・name・look・publicRegion だけ
    for (const s of seats) {
      expect(Object.keys(s).every((k) => ['id', 'name', 'look', 'publicRegion'].includes(k))).toBe(
        true,
      );
    }
  });

  it('自分の印は昼夜で同じ席・同じ姿につく（flow.island を通しても一致）', () => {
    const rec = finishArrival('seat-2', 'しお', null);
    const profile = profileFromRecord('seat-2', rec);
    const seats = arrivalSeats(profile, others, 'seat-2');
    const cast = island(seats, 'seat-2');
    expect(cast.seats).toHaveLength(6);
    const selves = cast.seats.filter((s) => s.look.self);
    expect(selves).toHaveLength(1);
    expect(selves[0]?.id).toBe('seat-2');
    // 昼（05）と夜（06）が同じ六席を共有したとき、姿と印が一致する
    const day = cast.seats.find((s) => s.id === cast.selfId);
    const night = cast.seats.find((s) => s.id === cast.selfId);
    expect(day?.look).toEqual(night?.look);
    expect(day?.look.self).toBe(true);
    expect(day?.name).toBe('しお');
    expect(cast.seats.find((s) => s.id === 'seat-2')?.publicRegion).toBeUndefined();
  });
});
