// 見本の実験画面。/lab/hello で開く。
// src/lab/ にファイルを 1 つ足すと /lab/<ファイル名> が増える（default export のコンポーネント）。

import { BEATS } from '@yoribi/scenario';
import { FullCanvas, type Draw } from '../FullCanvas.tsx';

const draw: Draw = (ctx, width, height) => {
  ctx.fillStyle = '#e9e3d6';
  ctx.fillRect(0, 0, width, height);

  const first = BEATS[0];
  ctx.fillStyle = '#2b2620';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 20px sans-serif';
  ctx.fillText('lab / hello', width / 2, height / 2 - 24);
  ctx.font = '15px sans-serif';
  if (first) ctx.fillText(`${first.id}  ${first.title}`, width / 2, height / 2 + 12);
};

export default function Hello() {
  return <FullCanvas draw={draw} />;
}
