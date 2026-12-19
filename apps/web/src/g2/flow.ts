import type { Look } from '@yoribi/art';

export interface Seat {
  readonly id: string;
  readonly name: string;
  readonly look: Look;
  readonly publicRegion?: string;
}

export function island(seats: readonly Seat[], selfId: string) {
  const ids = new Set(seats.map((seat) => seat.id));
  if (seats.length !== 6 || ids.size !== 6 || ids.has('') || !ids.has(selfId)) {
    throw new Error('六席と自分の席を確認してください');
  }
  return {
    selfId,
    seats: seats.map(({ id, name, look, publicRegion }) => ({
      id,
      name,
      look: {
        name,
        skin: look.skin,
        hair: { style: look.hair.style, color: look.hair.color },
        clothes: { style: look.clothes.style, color: look.clothes.color },
        item: { kind: look.item.kind, color: look.item.color },
        self: id === selfId,
      },
      ...(publicRegion ? { publicRegion } : {}),
    })),
  };
}

// 今日の状態と投稿処理は昼が所有する。夜と絵巻の間では同じ参照を保つ。
export type Flow<T> =
  | { page: 'arrival' }
  | { page: 'day' | 'fire' | 'today'; cast: ReturnType<typeof island>; today: T };

export type Action<T> =
  | { type: 'arrive'; seats: readonly Seat[]; selfId: string; today: T }
  | { type: 'night' | 'openToday' | 'backToFire' };

export function transition<T>(state: Flow<T>, action: Action<T>): Flow<T> {
  if (state.page === 'arrival') {
    if (action.type !== 'arrive') return state;
    return { page: 'day', cast: island(action.seats, action.selfId), today: action.today };
  }
  if (state.page === 'day' && action.type === 'night') return { ...state, page: 'fire' };
  if (state.page === 'fire' && action.type === 'openToday') return { ...state, page: 'today' };
  if (state.page === 'today' && action.type === 'backToFire') return { ...state, page: 'fire' };
  return state;
}
