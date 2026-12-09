// 時計。外から注入して使う。
//
// advance(dt) で進め、seek(t) で任意の時刻へ飛ぶ。どちらでも、同じ時刻なら同じ絵になる
// （アニメーションはすべて時刻の関数なので、途中の歩みに依存しない）。

export class Clock {
  /** 現在の時刻（ms） */
  time: number;
  /** 進む速さ（1 で等速、0 で止まる） */
  rate = 1;

  constructor(start = 0) {
    this.time = start;
  }

  advance(dt: number): number {
    this.time += dt * this.rate;
    return this.time;
  }

  seek(t: number): number {
    this.time = t;
    return this.time;
  }
}
