// キャラ表：六人の立ち姿と座り姿。和紙の台紙の上に、2 列 × 3 段。

import { Group, hash, Plane, TextBlock, type Rig, type Stage } from '@yoribi/stage';
import { CAST } from './cast.ts';
import { createFigure, POSES } from './figure.ts';
import { WASHI, DAY } from './palette.ts';
import { fromPoints, lumpy, oval, type Pt } from './shapes.ts';
import { STYLE } from './text.ts';
import { washi } from './washi.ts';
import { Shape } from '@yoribi/stage';

export function buildCastSheet(stage: Stage, seed: number): TextBlock[] {
  const back = stage.scene.add(new Plane('cast-back', { depth: 0 }));
  back.cache = true;
  // 台紙：生成りの大きな紙を 2 枚ずらして重ね、上下のはみ出しまで
  back
    .add(
      new Shape(
        fromPoints([
          [-120, -420],
          [1200, -420],
          [1200, 2360],
          [-120, 2360],
        ] as Pt[]),
        washi({ fill: '#efe2c6', rough: 14, rim: 10, seed: seed + 1 }),
        'sheet',
      ),
    )
    .set({ x: 0, y: 0 });
  // 段ごとに、色の紙をちぎって敷く（並べる場所の目安になる、やわらかい色）
  const tints = ['#d9e6d2', '#f3d7b8', '#dde0ec'];
  for (let row = 0; row < 3; row++) {
    back
      .add(
        new Shape(
          lumpy(560, 210, hash(seed, 'row', row), 0.05),
          washi({ fill: tints[row] as string, rough: 13, rim: 10, seed: seed + 10 + row }),
          `row${row}`,
        ),
      )
      .set({
        x: 540 + (row % 2 === 0 ? -20 : 20),
        y: 330 + row * 700,
        rotation: row % 2 ? 0.02 : -0.015,
      });
  }
  // 砂の色の小さな紙片（飾り）
  back
    .add(new Shape(oval(70, 40, 0, 0, 30), washi({ fill: DAY.sand, seed: seed + 40 }), 'chip1'))
    .set({ x: 70, y: 2120, rotation: 0.3 });

  const figs = stage.scene.add(new Plane('cast-figs', { depth: 0.5 }));
  const labels = stage.scene.add(new Plane('cast-labels', { depth: 0.8 }));
  labels.cache = true;
  const texts: TextBlock[] = [];
  CAST.forEach((look, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = 270 + col * 540;
    const base = 420 + row * 700;
    const stand: Rig = createFigure({
      look,
      seed: hash(seed, look.name),
      name: `${look.name}-stand`,
    });
    stand.set({ x: cx - 105, y: base, scaleX: 1.12, scaleY: 1.12 });
    stand.timeOffset = i * 397;
    stand.play(POSES.lean(i % 2 === 0 ? 1 : -1, 0.8 + (i % 3) * 0.2), { at: 0 });
    figs.add(stand);
    const sit: Rig = createFigure({ look, seed: hash(seed, look.name), name: `${look.name}-sit` });
    sit.set({ x: cx + 125, y: base - 10, scaleX: 1.12, scaleY: 1.12 });
    sit.timeOffset = i * 397 + 1500;
    sit.play(POSES.sit, { at: 0 });
    sit.setLayer('look', POSES.look(i % 2 === 0 ? -6 : 6, 2), { at: 0 });
    figs.add(sit);

    // 名前の札（小さな紙片）
    const tag = new Group(`tag-${i}`);
    const t = tag.add(new TextBlock(look.name, STYLE.name, { anchorX: 0.5, anchorY: 0.5 }));
    texts.push(t);
    tag
      .add(
        new Shape(
          lumpy(look.name.length > 3 ? 88 : 70, 30, hash(seed, 'tag', i), 0.04),
          washi({
            fill: look.self ? '#fff8ea' : WASHI.kinari,
            rough: 5,
            rim: 4,
            seed: seed + 60 + i,
          }),
          'tag-paper',
        ),
      )
      .set({ z: -1 });
    tag.set({ x: cx + 10, y: base + 70, rotation: (i % 2 ? 1 : -1) * 0.03 });
    labels.add(tag);
  });
  return texts;
}
