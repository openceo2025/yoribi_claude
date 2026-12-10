// キャラ表：六人の立ち姿と座り姿。

import { Group, Plane, roundRect, Shape, TextBlock, type Stage } from '@yoribi/stage';
import { CAST, makeFigure } from '../cast.ts';
import { cut, snip } from '../paper.ts';
import { PAPER } from '../palette.ts';
import { sit, stand, type StandVariant } from '../poses.ts';
import { styles } from '../text.ts';

/** 六人それぞれの立ち方（まっすぐ立たせない） */
export const STANDS: readonly StandVariant[] = [
  { tilt: -6, lean: -3, shift: -6, armL: 16, armR: -6, lookX: -6 },
  { tilt: 7, lean: 2, shift: 6, armL: 4, armR: -20, lookX: 5, lookY: 3 },
  { tilt: -4, lean: 3, shift: 4, armL: 12, armR: -12, lookX: 3 },
  { tilt: 5, lean: -2, shift: -5, armL: 24, armR: -5, lookX: -4, lookY: 2 },
  { tilt: 8, lean: 0, shift: 3, armL: 7, armR: -16, lookX: 6, lookY: 4 },
  { tilt: -8, lean: -4, shift: -4, armL: 10, armR: -26, lookX: -7, lookY: -2 },
];

const SITS: readonly StandVariant[] = [
  { tilt: -5, armL: 30, armR: -18, lookX: -5 },
  { tilt: 6, armL: -40, armR: 38, lookY: 5 },
  { tilt: -3, armL: 26, armR: -26 },
  { tilt: 6, armL: 34, armR: -36, lookX: 5 },
  { tilt: 8, armL: -30, armR: -20, lookX: 6, lookY: 4 },
  { tilt: -7, armL: -26, armR: 28, lookX: -8, lookY: -6 },
];

export function buildCast(stage: Stage): void {
  const back = stage.scene.add(new Plane('cast:back', { depth: 0 }));
  back.cache = true;
  back
    .add(
      new Shape(
        snip(roundRect(1400, 2900), 1, { jitter: 0 }),
        cut(PAPER.cream, { shadow: false, grain: 0.25 }),
      ),
    )
    .set({ x: 540, y: 960 });
  // 座り姿の段の下に、砂の色紙を 1 枚
  back
    .add(new Shape(snip(roundRect(1260, 1000), 2, { step: 60 }), cut(PAPER.sand)))
    .set({ x: 540, y: 1720, rotation: -0.03 });

  const figs = stage.scene.add(new Plane('cast:figs', { depth: 0.5 }));
  const tags = stage.scene.add(new Plane('cast:tags', { depth: 0.6 }));
  tags.cache = true;

  CAST.forEach((m, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    // 立ち姿：2 段 × 3
    const f = makeFigure(m);
    f.play(stand(STANDS[i]), { at: 0 });
    f.set({ x: 190 + col * 350, y: 520 + row * 560 });
    f.timeOffset = i * 431;
    figs.add(f);
    tag(tags, m.name, 190 + col * 350, 560 + row * 560, i);

    // 座り姿：2 段 × 3（少し小さく）
    const s = makeFigure(m, { suffix: '-sit' });
    s.play(sit(SITS[i]), { at: 0 });
    s.set({ x: 190 + col * 350, y: 1560 + row * 470, scaleX: 0.86, scaleY: 0.86 });
    s.timeOffset = i * 293 + 1700;
    figs.add(s);
  });
}

function tag(plane: Plane, text: string, x: number, y: number, i: number) {
  const g = new Group(`tag-${text}`);
  g.add(new Shape(snip(roundRect(170, 58), 50 + i, { step: 26 }), cut(PAPER.cream))).set({ z: -1 });
  g.add(new TextBlock(text, styles.name, { anchorX: 0.5, anchorY: 0.5 }));
  g.set({ x, y, rotation: (i % 2 ? 1 : -1) * 0.04 });
  plane.add(g);
}
