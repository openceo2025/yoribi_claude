import { BEATS } from '@yoribi/scenario';
import { FullCanvas, type Draw } from './FullCanvas.tsx';

// 土台の確認用。見た目のデザインはしていない。
const draw: Draw = (ctx, width, height) => {
  ctx.fillStyle = '#1f2a33';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#f2ede4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(Math.min(width, height) * 0.12)}px sans-serif`;
  ctx.fillText('YORIBI', width / 2, height / 2);

  ctx.font = '14px sans-serif';
  ctx.fillText(`${BEATS.length} beats`, width / 2, height / 2 + Math.min(width, height) * 0.1);
};

export function Home() {
  return <FullCanvas draw={draw} />;
}
