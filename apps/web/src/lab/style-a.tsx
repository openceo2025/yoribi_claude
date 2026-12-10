// /lab/style-a … 絵の方向 A（ちぎり絵）。中身は packages/art-a（mountStyleA）。
// 指定は labQuery() で読む（scene / demo / progress / t / freeze）。説明は packages/art-a/src/lab.ts。

import '@fontsource/klee-one/400.css';
import '@fontsource/klee-one/600.css';
import { useEffect, useRef } from 'react';
import { mountStyleA } from '@yoribi/art-a';
import { Stage } from '@yoribi/stage';
import { labQuery, labStageOptions, loadImage, runLab } from '../labkit.ts';
import amaraUrl from '../../../../fixtures/photos/trunk-harvest.jpg';
import lukaUrl from '../../../../fixtures/photos/sweet-potatoes.jpg';
import futaUrl from '../../../../fixtures/photos/cherry-tomatoes.jpg';

export default function StyleA() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const stage = new Stage({ canvas, ...labStageOptions(q), paper: '#efe2c6' });
    let lab: ReturnType<typeof mountStyleA> | null = null;
    let disposed = false;
    const before = Promise.all([loadImage(amaraUrl), loadImage(lukaUrl), loadImage(futaUrl)]).then(
      ([amara, luka, futa]) => {
        if (disposed) return;
        lab = mountStyleA(stage, q, { amara, luka, futa }, canvas);
        return lab.ready;
      },
    );
    const stop = runLab(stage, q, { before });
    return () => {
      disposed = true;
      lab?.dispose();
      stop();
    };
  }, []);
  return <canvas ref={ref} className="full-canvas" />;
}
