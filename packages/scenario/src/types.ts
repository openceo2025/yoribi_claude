import type { BeatId } from './beats.generated.ts';

export type { BeatId };

/** 三十日の一日。 */
export type Day =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21
  | 22
  | 23
  | 24
  | 25
  | 26
  | 27
  | 28
  | 29
  | 30;

/** その日の何番目のビートか。 */
export type Slot = 1 | 2 | 3;

/** 先へ進むのに必要な人数。 */
export type Need = 1 | 2 | 3;

/**
 * 物語の一場面。文言は legacy/yoribi.html の YB.BEATS から機械的に抽出したもので、一字も変えない。
 */
export interface Beat {
  readonly id: BeatId;
  readonly day: Day;
  readonly slot: Slot;
  /** 見出し */
  readonly title: string;
  /** 語り */
  readonly narration: string;
  /** 写真の要求 */
  readonly request: string;
  /** 例（「・」区切りを配列にしたもの。無ければ空配列） */
  readonly examples: readonly string[];
  readonly need: Need;
}
