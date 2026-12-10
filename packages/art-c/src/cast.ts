// 六人の一覧（キャラ表）と、刷り色の表。

import { circle, Plane, Shape, TextBlock, roundRect, svg, type Stage } from '@yoribi/stage';
import { CAST, createFigure, itemNode, POSES, selfMark, type PoseName } from './figure.ts';
import { INK_NAMES, print, type InkName } from './inks.ts';
import { carve } from './shapes.ts';
import { nameStyle, headStyle, SP } from './text.ts';

const STAND: PoseName[] = ['pointUp', 'standLean', 'stand', 'standShy', 'palm', 'standLean'];
const SIT: PoseName[] = ['sit', 'holdBelly', 'sit', 'huddle', 'sit', 'seaGaze'];

export function buildCast(stage: Stage, seed: number): TextBlock[] {
  const texts: TextBlock[] = [];
  const back = stage.scene.add(new Plane('cast:back', { depth: 0 }));
  back.cache = true;
  // 床の代わりの、刷りの帯（立ち姿の段と座り姿の段）。斜めに少し傾ける
  const tint = [
    { y: 450, ink: [{ ink: 'Y' as InkName, a: 0.32 }] },
    { y: 970, ink: [{ ink: 'K' as InkName, a: 0.34 }] },
    { y: 1500, ink: [{ ink: 'B' as InkName, a: 0.16 }] },
    {
      y: 1900,
      ink: [
        { ink: 'Y' as InkName, a: 0.24 },
        { ink: 'K' as InkName, a: 0.16 },
      ],
    },
  ];
  tint.forEach((b, i) =>
    back
      .add(
        new Shape(
          carve(
            svg(`M -620 -40 C -200 -70 200 -20 620 -50 L 620 70 C 200 50 -200 90 -620 60 Z`),
            seed + i * 7,
            { amp: 4 },
          ),
          print(b.ink),
          `floor${i}`,
        ),
      )
      .set({ x: 540, y: b.y, rotation: i % 2 ? 0.02 : -0.015 }),
  );
  const title = back.add(
    new TextBlock(`六人${SP}立つ・座る`, headStyle, { anchorX: 0.5, anchorY: 0.5, name: 'title' }),
  );
  title.set({ x: 540, y: 40 });
  title.blend = 'multiply';
  texts.push(title);

  const chars = stage.scene.add(new Plane('cast:chars', { depth: 0.6 }));
  const cols = [190, 540, 890];
  CAST.forEach((look, i) => {
    const col = cols[i % 3] ?? 540;
    const row = Math.floor(i / 3);
    // 立ち姿
    const a = createFigure(look, { seed: seed * 31 + i, name: `stand${i}` });
    a.set({ x: col, y: 430 + row * 520, scaleX: 1.12, scaleY: 1.12 });
    a.play(POSES[STAND[i] ?? 'stand'], { at: 0 });
    const it = itemNode(look.item, seed + i);
    if (it) {
      if (look.item === 'basket') a.socket('handL').add(it);
      else if (look.item === 'gourd') a.socket('ground').add(it).set({ x: -110, y: -6 });
      else a.socket('handR').add(it);
    }
    if (i === 2) a.socket('handL').add(selfMark(seed));
    chars.add(a);
    // 座り姿
    const b = createFigure(look, { seed: seed * 31 + i, name: `sit${i}` });
    b.set({ x: col, y: 1480 + row * 400, scaleX: 1.0, scaleY: 1.0 });
    b.play(POSES[SIT[i] ?? 'sit'], { at: 0 });
    b.timeOffset = 900 + i * 300;
    if (i === 2) b.socket('handL').add(selfMark(seed + 1));
    chars.add(b);
    // 名前
    const name = back.add(
      new TextBlock(look.name, nameStyle, { anchorX: 0.5, anchorY: 0, name: `name${i}` }),
    );
    name.set({ x: col, y: 450 + row * 520 + 34 });
    name.blend = 'multiply';
    texts.push(name);
  });
  return texts;
}

/** 刷り色の表：5 色と、その掛け合わせ（2 色ずつ、濃さ違い）。実物で確かめる用。 */
export function buildInks(stage: Stage, seed: number): TextBlock[] {
  const texts: TextBlock[] = [];
  const p = stage.scene.add(new Plane('inks', { depth: 0.5 }));
  const cell = 150;
  INK_NAMES.forEach((a, i) => {
    INK_NAMES.forEach((b, j) => {
      const x = 170 + j * (cell + 20);
      const y = 260 + i * (cell + 20);
      const layers = i === j ? [{ ink: a }] : [{ ink: a }, { ink: b }];
      p.add(
        new Shape(carve(roundRect(cell, cell, 10), seed + i * 9 + j), print(layers), `c${i}${j}`),
      ).set({ x, y });
    });
  });
  // 重ねの見本：3 つの円（山吹・朱・藍）の掛け合わせ
  (['Y', 'R', 'B'] as InkName[]).forEach((k, i) => {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    p.add(
      new Shape(carve(circle(170), seed + 50 + i, { amp: 3 }), print([{ ink: k }]), `v${k}`),
    ).set({
      x: 540 + Math.cos(a) * 110,
      y: 1380 + Math.sin(a) * 110,
    });
  });
  return texts;
}
