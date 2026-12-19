// 昼の一日（WP-05）の状態。純粋な規則だけを持ち、描画には触れない。
//
// - 一日は B01（朝）→ B02（昼）→ B03（夕）の 3 ビートを順に開く（PLAN §7 D2）。
//   開いたビートには後からでも誰でも写真を置ける。
// - 一つのビートに同じ席が置けるのは 1 枚だけ（置き直すと差し替え。再訪で重複しない）。
// - 必要人数ぶんの席が置いたら「足りる」。誰が置いたかは問わない（本人が未投稿でもよい）。
// - 写真に添えるひとことは任意、40 字まで（D5）。
// - 「今日はここまで」で一日を閉じ（endDay）、夜明け（dawnAt）までは次の日を開かない。

import { BEATS, type Beat } from '@yoribi/scenario';

export const DAY1_BEAT_IDS = ['B01', 'B02', 'B03'] as const;
export type Day1BeatId = (typeof DAY1_BEAT_IDS)[number];

/** 写真に添えるひとことの上限（文字数。D5） */
export const MAX_CAPTION = 40;

/** 一日の長さ（ms）。次の日の夜明けは前の日の夜明け + 24 時間 */
export const DAY_MS = 24 * 60 * 60 * 1000;

export function beatMeta(id: Day1BeatId): Beat {
  const b = BEATS.find((x) => x.id === id);
  if (!b) throw new Error(`ビート ${id} がない`);
  return b;
}

export const DAY1_NEEDS: Record<Day1BeatId, number> = {
  B01: beatMeta('B01').need,
  B02: beatMeta('B02').need,
  B03: beatMeta('B03').need,
};

export function captionLength(text: string): number {
  return [...text].length;
}

export function isValidCaption(text: string): boolean {
  return captionLength(text) <= MAX_CAPTION;
}

export interface Day1Post {
  readonly seatId: string;
  /** 写真の番号（呼び出し側が読み込んだ写真の一覧の添字） */
  readonly photo: number;
  /** 添え文（任意、40 字まで。空文字あり） */
  readonly caption: string;
  /** 置いた時刻（ms）。演出と、置かれた順に使う */
  readonly at: number;
}

export interface BeatState {
  readonly id: Day1BeatId;
  opened: boolean;
  /** 開いた時刻（ms） */
  openedAt: number | null;
  /** 足りた時刻（ms）。まだ足りなければ null */
  satisfiedAt: number | null;
  posts: Day1Post[];
}

export interface TodaySnapshot {
  readonly day: number;
  readonly dawnAt: number;
  readonly ended: boolean;
  readonly endedAt: number | null;
  readonly beats: readonly {
    readonly id: Day1BeatId;
    readonly opened: boolean;
    readonly openedAt: number | null;
    readonly satisfiedAt: number | null;
    readonly posts: readonly Day1Post[];
  }[];
}

export interface TodayInit {
  /** 何日目か（既定 1） */
  day?: number;
  /** 次の夜明けの時刻（ms）。この時刻より前は次の日を開かない */
  dawnAt?: number;
  /** 最初から終わった状態にする（読み込み用） */
  ended?: boolean;
  endedAt?: number | null;
  /** 最初のビートが開く時刻（ms、既定 0） */
  now?: number;
  beats?: BeatState[];
}

export interface PostInput {
  seatId: string;
  photo: number;
  caption?: string;
}

export interface PostResult {
  /** 新しく置かれた */
  added: boolean;
  /** 同じ席の置き直し（枚数は増えない） */
  updated: boolean;
  /** この投稿で足りた */
  satisfied: boolean;
  /** この投稿で次（または今日の終わり）へ進めるようになった */
  advanced: boolean;
}

/**
 * 今日の状態と投稿処理。昼が所有し、夜（06）は同じ参照を開いて同じ post を使う。
 */
export class Today {
  readonly day: number;
  readonly dawnAt: number;
  ended: boolean;
  endedAt: number | null;
  private beats: BeatState[];
  private listeners = new Set<() => void>();

  constructor(init: TodayInit = {}) {
    this.day = init.day ?? 1;
    this.dawnAt = init.dawnAt ?? DAY_MS;
    this.ended = init.ended ?? false;
    this.endedAt = init.endedAt ?? null;
    const now = init.now ?? 0;
    if (init.beats) {
      this.beats = init.beats.map((b) => ({ ...b, posts: b.posts.map((p) => ({ ...p })) }));
    } else {
      this.beats = DAY1_BEAT_IDS.map((id, i) => ({
        id,
        opened: i === 0,
        openedAt: i === 0 ? now : null,
        satisfiedAt: null,
        posts: [],
      }));
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private beat(id: Day1BeatId): BeatState {
    const b = this.beats.find((x) => x.id === id);
    if (!b) throw new Error(`ビート ${id} がない`);
    return b;
  }

  need(id: Day1BeatId): number {
    return DAY1_NEEDS[id];
  }

  isOpen(id: Day1BeatId): boolean {
    return this.beat(id).opened;
  }

  openedAt(id: Day1BeatId): number | null {
    return this.beat(id).openedAt;
  }

  satisfiedAt(id: Day1BeatId): number | null {
    return this.beat(id).satisfiedAt;
  }

  posts(id: Day1BeatId): readonly Day1Post[] {
    return this.beat(id).posts;
  }

  postOf(id: Day1BeatId, seatId: string): Day1Post | undefined {
    return this.beat(id).posts.find((p) => p.seatId === seatId);
  }

  /** 置いた席の数（同じ席は 1 枚と数える） */
  count(id: Day1BeatId): number {
    return this.beat(id).posts.length;
  }

  isEnough(id: Day1BeatId): boolean {
    return this.count(id) >= this.need(id);
  }

  /** あと何人ぶん足りないか */
  remaining(id: Day1BeatId): number {
    return Math.max(0, this.need(id) - this.count(id));
  }

  /**
   * 写真を置く。開いていないビートには置けない。
   * 同じ席がもう一度置いたときは差し替え（枚数は増やさない＝再訪で重複しない）。
   * ひとことが 40 字を超えたら投げる。
   */
  post(id: Day1BeatId, input: PostInput, at: number): PostResult {
    const b = this.beat(id);
    if (!b.opened) throw new Error(`ビート ${id} はまだ開いていない`);
    const seatId = input.seatId;
    if (!seatId) throw new Error('席がありません');
    if (!Number.isInteger(input.photo) || input.photo < 0) {
      throw new Error('写真が正しくありません');
    }
    const caption = input.caption ?? '';
    if (!isValidCaption(caption)) {
      throw new Error(`ひとことは ${MAX_CAPTION} 字までです`);
    }
    const hadEnough = this.count(id) >= this.need(id);
    const existing = b.posts.find((p) => p.seatId === seatId);
    if (existing) {
      (existing as { photo: number }).photo = input.photo;
      (existing as { caption: string }).caption = caption;
      (existing as { at: number }).at = at;
      this.emit();
      return { added: false, updated: true, satisfied: false, advanced: false };
    }
    b.posts.push({ seatId, photo: input.photo, caption, at });
    const nowEnough = this.count(id) >= this.need(id);
    const satisfied = nowEnough && !hadEnough;
    if (satisfied) b.satisfiedAt = at;
    let advanced = false;
    if (satisfied) {
      const idx = DAY1_BEAT_IDS.indexOf(id);
      const next = DAY1_BEAT_IDS[idx + 1];
      if (next) {
        const nb = this.beat(next);
        if (!nb.opened) {
          nb.opened = true;
          nb.openedAt = at;
        }
        advanced = true;
      }
    }
    this.emit();
    return { added: true, updated: false, satisfied, advanced };
  }

  /** ページ番号（0..3）から、そのページのビートへ。3 は「今日はここまで」 */
  beatAtPage(page: number): Day1BeatId | null {
    return DAY1_BEAT_IDS[page] ?? null;
  }

  /** ページ page から次へ進めるか（昼の Pager.canAdvance に渡す） */
  canAdvance(page: number): boolean {
    const id = this.beatAtPage(page);
    if (id === null) return false; // 「今日はここまで」の先にはない（無限に進まない）
    return this.isEnough(id);
  }

  /** 「今日はここまで」：一日を閉じる。夜へ進む合図 */
  endDay(at: number): void {
    if (this.ended) return;
    this.ended = true;
    this.endedAt = at;
    this.emit();
  }

  /** 次の日を開いてよいか。一日を閉じていて、夜明け（dawnAt）を過ぎていること */
  canOpenNextDay(now: number): boolean {
    return this.ended && now >= this.dawnAt;
  }

  /** 次の日を開く。夜明け前・一日の途中は投げる */
  openNextDay(now: number): Today {
    if (!this.ended) throw new Error('まだ今日は終わっていません');
    if (now < this.dawnAt) throw new Error('夜明け前です');
    return new Today({ day: this.day + 1, dawnAt: this.dawnAt + DAY_MS, now });
  }

  snapshot(): TodaySnapshot {
    return {
      day: this.day,
      dawnAt: this.dawnAt,
      ended: this.ended,
      endedAt: this.endedAt,
      beats: this.beats.map((b) => ({
        id: b.id,
        opened: b.opened,
        openedAt: b.openedAt,
        satisfiedAt: b.satisfiedAt,
        posts: b.posts.map((p) => ({ ...p })),
      })),
    };
  }

  static fromSnapshot(s: TodaySnapshot): Today {
    return new Today({
      day: s.day,
      dawnAt: s.dawnAt,
      ended: s.ended,
      endedAt: s.endedAt,
      beats: s.beats.map((b) => ({
        id: b.id,
        opened: b.opened,
        openedAt: b.openedAt,
        satisfiedAt: b.satisfiedAt,
        posts: b.posts.map((p) => ({ ...p })),
      })),
    });
  }
}

/** 夜明けの既定の時刻（地方時の朝 6 時）を、その日付の ms で返す */
export function dawnAfter(now: number, hour = 6): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}
