// /lab/style-b … 絵の方向 B（色紙の切り絵）の仮の画面。WP-03B がこのファイルと packages/art-b を作り替える。
// いまは案の名前だけを描く。

import '@fontsource/zen-maru-gothic/500.css';
import '@yoribi/art-b';
import { useEffect, useRef } from 'react';
import { cutPaper, flat, Plane, roundRect, Shape, Stage, TextBlock } from '@yoribi/stage';
import { labQuery, labStageOptions, runLab } from '../labkit.ts';

const TITLE = '案 B';
const NAME = '色紙の切り絵';
const PACKAGE = 'packages/art-b';

export default function StyleB() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#d9d5cc' });
    const p = stage.scene.add(new Plane('back', { depth: 0 }));
    p.add(
      new Shape(cutPaper(roundRect(1300, 2900), { seed: 1, jitter: 0 }), flat({ fill: '#e4dfd4' })),
    ).set({ x: 540, y: 960 });
    const style = {
      family: 'Zen Maru Gothic',
      weight: 500,
      color: '#3d3a35',
      align: 'center' as const,
    };
    const title = p.add(
      new TextBlock(TITLE, { ...style, size: 96 }, { anchorX: 0.5, anchorY: 0.5 }),
    );
    const name = p.add(new TextBlock(NAME, { ...style, size: 64 }, { anchorX: 0.5, anchorY: 0.5 }));
    const note = p.add(
      new TextBlock(
        `仮の画面（${PACKAGE}）`,
        { ...style, size: 30, color: '#7a746a' },
        { anchorX: 0.5, anchorY: 0.5 },
      ),
    );
    title.set({ x: 540, y: 820 });
    name.set({ x: 540, y: 960 });
    note.set({ x: 540, y: 1080 });
    return runLab(stage, q, {
      before: Promise.all([title.whenReady(), name.whenReady(), note.whenReady()]),
    });
  }, []);
  return <canvas ref={ref} className="full-canvas" />;
}
