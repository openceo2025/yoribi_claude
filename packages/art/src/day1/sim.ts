// 六席シミュレータ（開発専用）。
//
// 一人でも最後まで通せるように、仲間の席が時間をおいて自動で写真を置く。
// 規則は曲げない（DEV_SOLO は作らない）：置くのは仲間の席だけで、Today.post をそのまま呼ぶ。
// 開いていないビートには置かない。必要人数を超えて置かない。
// - B01（必要 3）と B03（必要 3）は仲間が 2 枚まで置き、最後の 1 枚は本人に残す。
// - B02（必要 1）は仲間が 1 枚置いて満たす（本人が未投稿でもビートが満たされる場合の確認）。
//
// このファイルは本番ビルドに含めない（apps/web/src/lab/day1.tsx が import.meta.env.DEV のときだけ読む）。

import { DAY1_BEAT_IDS, type Day1BeatId, type Today } from './state.ts';
import { day1BeatText } from './texts.ts';

export interface SimSeat {
  readonly id: string;
  /** その席の持ち写真の番号 */
  readonly photo: number;
  /** 添え文（省略時はビートの例から選ぶ） */
  readonly caption?: string;
}

export interface SimOptions {
  readonly selfId: string;
  readonly seats: readonly SimSeat[];
  /** 仲間が置き始めるまでの時間（ms）と、その間隔 */
  readonly delayMs?: number;
  readonly gapMs?: number;
  /** 本人に最後の 1 枚を残すか（ビートごと。既定は B02 だけ残さない） */
  readonly leaveSelf?: Partial<Record<Day1BeatId, boolean>>;
}

interface Scheduled {
  beat: Day1BeatId;
  seat: SimSeat;
  index: number;
  at: number;
  caption: string;
}

const DEFAULT_LEAVE_SELF: Record<Day1BeatId, boolean> = { B01: true, B02: false, B03: true };

/**
 * 仲間の自動投稿。tick(now) を毎フレーム呼ぶと、時刻が来た仲間の投稿を Today.post へ流す。
 * 規則を変えないので、本物の投稿と同じ判定（必要人数・開いたビート・40 字）を通る。
 */
export class Simulator {
  readonly selfId: string;
  private seats: SimSeat[];
  private delayMs: number;
  private gapMs: number;
  private leaveSelf: Record<Day1BeatId, boolean>;
  /** 時刻が来た順の予定。ビートが開いたときに足す */
  private queue: Scheduled[] = [];
  private planned = new Set<Day1BeatId>();
  private posted = 0;

  constructor(o: SimOptions) {
    this.selfId = o.selfId;
    this.seats = o.seats.filter((s) => s.id !== o.selfId);
    this.delayMs = o.delayMs ?? 2200;
    this.gapMs = o.gapMs ?? 2200;
    this.leaveSelf = { ...DEFAULT_LEAVE_SELF, ...(o.leaveSelf ?? {}) };
  }

  get posts(): number {
    return this.posted;
  }

  /** 次に仲間が置く予定（撮影・試験の確認用） */
  scheduled(): readonly { beat: Day1BeatId; seatId: string; at: number }[] {
    return this.queue.map((s) => ({ beat: s.beat, seatId: s.seat.id, at: s.at }));
  }

  /** 時刻 now まで進める。today に直接 post する */
  tick(now: number, today: Today): void {
    for (const id of DAY1_BEAT_IDS) {
      if (this.planned.has(id)) continue;
      if (!today.isOpen(id)) continue;
      const openedAt = today.openedAt(id) ?? 0;
      this.planned.add(id);
      const need = today.need(id);
      const text = day1BeatText(id);
      // 本人が置かなかったときは need-1 人まで、本人が置いたときは need 人まで（後で tick で絞る）
      for (let i = 0; i < need && i < this.seats.length; i++) {
        const seat = this.seats[i] as SimSeat;
        const caption = seat.caption ?? text.examples[i % text.examples.length] ?? '';
        this.queue.push({
          beat: id,
          seat,
          index: i,
          at: openedAt + this.delayMs + i * this.gapMs,
          caption: caption.slice(0, 40),
        });
      }
      this.queue.sort((a, b) => a.at - b.at);
    }
    // 時刻が来たものを順に。足りたビート・置いた席には重ねて置かない
    for (const s of [...this.queue]) {
      if (s.at > now) continue;
      this.queue.splice(this.queue.indexOf(s), 1);
      if (!today.isOpen(s.beat) || today.isEnough(s.beat)) continue;
      if (today.postOf(s.beat, s.seat.id)) continue;
      // 本人に最後の 1 枚を残すビートでは、本人が未投稿のあいだは仲間は need-1 枚まで
      const leave = this.leaveSelf[s.beat] ?? DEFAULT_LEAVE_SELF[s.beat];
      const selfPosted = today.postOf(s.beat, this.selfId) !== undefined;
      const cap = leave && !selfPosted ? Math.max(0, today.need(s.beat) - 1) : today.need(s.beat);
      if (today.count(s.beat) >= cap) continue;
      today.post(
        s.beat,
        { seatId: s.seat.id, photo: s.seat.photo, caption: s.caption },
        Math.min(s.at, now),
      );
      this.posted++;
    }
  }
}
