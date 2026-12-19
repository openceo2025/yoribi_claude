// 最初の漂着（WP-07）の状態。純粋な規則だけを持ち、描画には触れない。
//
// - 姿は席（seatId）から一度だけ決まる（randomLook。seed は席の id から作る）。引き直しはない（D1）。
//   同じ席なら、初回でも再読込でも同じ姿になる。名前に影響されない。
// - 島で呼ばれる名前は本人が紙に書く（1〜12 字）。
// - 出身の国・地域は任意。見せる場合は publicRegion に残し、見せない・空なら何も残さない（D6）。
//   05・06 へ渡すのは、六席の id・確定した look・呼び名 name・公開を選んだ publicRegion だけと selfId。

import { hash } from '@yoribi/stage';
import type { Look } from '../figure.ts';
import { randomLook } from '../looks.ts';

export const MAX_NAME = 12;
export const MAX_REGION = 20;

export function seatSeed(seatId: string): number {
  return hash('seat', seatId) % 1_000_000;
}

/** 席から一度だけ決まる、自分の姿（自分の印つき） */
export function arrivalLook(seatId: string): Look {
  const base = randomLook(seatSeed(seatId), '');
  return { ...base, name: '', self: true };
}

export interface ArrivalRecord {
  readonly seatId: string;
  readonly name: string;
  /** 見せることを選んだ国・地域。見せない・空なら持たない */
  readonly publicRegion?: string;
  /** 出身を隠した（見せないを選んだ／空だった） */
  readonly hiddenRegion: boolean;
}

export interface ArrivalProfile {
  readonly seatId: string;
  readonly look: Look;
  readonly name: string;
  readonly publicRegion?: string;
  readonly hiddenRegion: boolean;
}

export function isValidName(name: string): boolean {
  const n = [...name.trim()].length;
  return n >= 1 && n <= MAX_NAME;
}

export function isValidRegion(region: string): boolean {
  return [...region.trim()].length <= MAX_REGION;
}

/**
 * 名前と出身を確かめて記録にする。
 * regionInput が null または空白なら「見せない」＝ publicRegion を持たない。
 */
export function finishArrival(
  seatId: string,
  name: string,
  regionInput: string | null,
): ArrivalRecord {
  if (!seatId) throw new Error('席がありません');
  const cleanName = name.trim();
  if (!isValidName(cleanName)) throw new Error(`名前は 1〜${MAX_NAME} 字です`);
  const region = regionInput === null ? '' : regionInput.trim();
  if (!isValidRegion(region)) throw new Error(`国・地域は ${MAX_REGION} 字までです`);
  if (region) {
    return { seatId, name: cleanName, publicRegion: region, hiddenRegion: false };
  }
  return { seatId, name: cleanName, hiddenRegion: true };
}

/** 記録から、今日の姿つきのプロフィールを作る。記録の席が違えば使わない */
export function profileFromRecord(
  seatId: string,
  record: ArrivalRecord | null | undefined,
): ArrivalProfile {
  const look = arrivalLook(seatId);
  if (!record || record.seatId !== seatId || !isValidName(record.name)) {
    return { seatId, look, name: '', hiddenRegion: true };
  }
  const base = { seatId, look, name: record.name.trim(), hiddenRegion: record.hiddenRegion };
  if (!record.hiddenRegion && record.publicRegion && isValidRegion(record.publicRegion)) {
    return { ...base, publicRegion: record.publicRegion.trim() };
  }
  return { ...base, hiddenRegion: true };
}

export interface ArrivalSeat {
  readonly id: string;
  readonly name: string;
  readonly look: Look;
  readonly publicRegion?: string;
}

export interface ArrivalOther {
  readonly id: string;
  readonly name: string;
  readonly look: Look;
  /** すでに浜にいるか。false なら「漂流中」の絵 */
  readonly arrived: boolean;
  readonly publicRegion?: string;
}

/** 記録から、六席への受け渡しを作る（others は五席。自分はその 3 番目に入る） */
export function arrivalSeats(
  profile: ArrivalProfile,
  others: readonly ArrivalOther[],
  selfId: string = profile.seatId,
): ArrivalSeat[] {
  const myId = selfId;
  const selfSeat: ArrivalSeat = {
    id: myId,
    name: profile.name.trim() || 'あなた',
    look: { ...profile.look, name: profile.name.trim(), self: true },
    ...(profile.hiddenRegion || !profile.publicRegion
      ? {}
      : { publicRegion: profile.publicRegion }),
  };
  const out: ArrivalSeat[] = [];
  let inserted = false;
  const list = others.slice(0, 5);
  for (const o of list) {
    out.push({
      id: o.id,
      name: o.name,
      look: { ...o.look, name: o.name, self: false },
      ...(o.publicRegion ? { publicRegion: o.publicRegion } : {}),
    });
    if (out.length === 2 && !inserted) {
      out.push(selfSeat);
      inserted = true;
    }
  }
  if (!inserted) out.push(selfSeat);
  // 6 席に満たないときは、空席を「漂流中」として足す（id は席の並びで一意）
  let k = 0;
  while (out.length < 6) {
    k++;
    const id = `${myId}-empty-${k}`;
    if (out.some((s) => s.id === id) || id === myId) continue;
    out.push({ id, name: '漂流中', look: { ...emptyLook(), name: '漂流中', self: false } });
  }
  return out.slice(0, 6);
}

function emptyLook(): Look {
  // 使わない空席の仮の姿（描画では「漂流中」の絵に差し替える）
  return randomLook(0, '');
}

// ---------------------------------------------------------------------------
// 保存（再読込で姿・名前・出身を保つ）

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const ARRIVAL_STORAGE_KEY = (seatId: string) => `yoribi.arrival.v1.${seatId}`;

export function saveArrival(
  storage: StorageLike | null | undefined,
  record: ArrivalRecord,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(ARRIVAL_STORAGE_KEY(record.seatId), JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadArrival(
  storage: StorageLike | null | undefined,
  seatId: string,
): ArrivalRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ARRIVAL_STORAGE_KEY(seatId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ArrivalRecord>;
    if (v.seatId !== seatId || typeof v.name !== 'string' || !isValidName(v.name)) return null;
    const hidden = v.hiddenRegion === true || !v.publicRegion;
    if (!hidden && (typeof v.publicRegion !== 'string' || !isValidRegion(v.publicRegion))) {
      return null;
    }
    return hidden
      ? { seatId, name: v.name, hiddenRegion: true }
      : {
          seatId,
          name: v.name,
          publicRegion: String(v.publicRegion),
          hiddenRegion: false,
        };
  } catch {
    return null;
  }
}
