// /lab/style-c … 絵の方向 C（版画の絵本）。中身は packages/art-c（mountStyleC）。
//
//   指定なし                    場面 1（昼）。上へフリックで場面 2 へ。空の枠を押すと写真を置く
//   ?scene=cast|day1|day1-after|day2|night|night-wide|inks
//   ?scene=day1&progress=0.5    場面 1 から 2 へのめくりの途中
//   ?demo=flick|place|night     台本つきの再生（くり返す）
//   共通：t、freeze=1、seed、fps、debug、bench、cache=0（labkit.ts）

import '@fontsource/kaisei-decol/700.css';
import '@fontsource/kiwi-maru/500.css';
import { useEffect, useRef } from 'react';
import { mountStyleC, STAGE_COLORS } from '@yoribi/art-c';
import { Stage } from '@yoribi/stage';
import { labQuery, labStageOptions, runLab } from '../labkit.ts';

export default function StyleC() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const q = labQuery();
    const stage = new Stage({ canvas, ...labStageOptions(q), ...STAGE_COLORS });
    const m = mountStyleC(stage, canvas, q);
    const stop = runLab(stage, q, { before: m.before, report: m.report });
    return () => {
      m.dispose();
      stop();
    };
  }, []);
  return <canvas ref={ref} className="full-canvas" />;
}
