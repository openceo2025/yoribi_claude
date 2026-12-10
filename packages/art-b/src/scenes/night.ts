// 夜の焚火（仮）。
import type { Stage } from '@yoribi/stage';

export const NIGHT_PERIOD = 9000;

export function buildNight(stage: Stage, o: { wide: boolean }): { frame: (t: number) => void } {
  void stage;
  void o;
  return { frame: () => {} };
}
