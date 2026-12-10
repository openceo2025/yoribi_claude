// 夜の焚火（仮）。
import type { Stage, TextBlock } from '@yoribi/stage';

export type NightMode = 'still' | 'wide' | 'demo';

export function buildNight(stage: Stage, seed: number, mode: NightMode): { texts: TextBlock[] } {
  void stage;
  void seed;
  void mode;
  return { texts: [] };
}
