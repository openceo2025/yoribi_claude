// /lab/style-b … 絵の方向 B（色紙の切り絵）。中身は packages/art-b（mountStyleB）。
// この入口は、フォントの CSS と写真を読み、Stage を作って渡すだけ。

import '@fontsource/zen-maru-gothic/500.css';
import '@fontsource/zen-maru-gothic/700.css';
import { useEffect, useRef } from 'react';
import { mountStyleB, STYLE_B_PAPER } from '@yoribi/art-b';
import { Stage } from '@yoribi/stage';
import { labQuery, labStageOptions, runLab } from '../labkit.ts';
import amaraUrl from '../../../../fixtures/photos/trunk-harvest.jpg';
import lucaUrl from '../../../../fixtures/photos/sweet-potatoes.jpg';
import futaUrl from '../../../../fixtures/photos/cherry-tomatoes.jpg';

export default function StyleB() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const stage = new Stage({ canvas, ...labStageOptions(q), paper: STYLE_B_PAPER });
    const m = mountStyleB(stage, q, canvas, {
      photos: { amara: amaraUrl, luca: lucaUrl, futa: futaUrl },
    });
    const stop = runLab(stage, q, { before: m.before, report: m.report });
    return () => {
      m.dispose();
      stop();
    };
  }, []);
  return <canvas ref={ref} className="full-canvas" />;
}
